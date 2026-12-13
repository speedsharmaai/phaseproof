import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { approvedProject, cliAsync, put } from './helpers.mjs';
import { MANIFEST, fakeDocker, recorded } from './sim-fake.mjs';
import { useDocker } from '../scripts/lib/sim/docker.mjs';
import { doorSpec, projectName } from '../scripts/lib/sim/compose.mjs';
import { judgeSeal, probeProblems, reasonText, runProbe } from '../scripts/lib/sim/seal.mjs';

const door = doorSpec({ app: 3000 });
const judge = (mutate) => {
  const r = recorded();
  mutate?.(r);
  return judgeSeal({ containers: r.containers, network: r.network, project: 'pp-sim-0281ab21', door });
};
const app = (r) => r.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'app');
const doorBox = (r) => r.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'door');
const texts = (r) => r.reasons.map(reasonText).join('\n');

test('a clean stack, as docker created it, is sealed', () => {
  const r = judge();
  assert.equal(r.sealed, true);
  assert.deepEqual(r.reasons, []);
  assert.deepEqual(r.containers.map((c) => [c.service, c.networks.length]), [['app', 1], ['door', 2]]);
});

test('a service on a second network is not sealed, and the reason names the service', () => {
  const r = judge((x) => (app(x).NetworkSettings.Networks.pp_other = {}));
  assert.equal(r.sealed, false);
  assert.match(texts(r), /service app \(container \/?pp-sim-0281ab21-app-1\) is attached to pp_other, not to the sealed network alone/);
});

test('host networking is not sealed', () => {
  const r = judge((x) => (app(x).HostConfig.NetworkMode = 'host'));
  assert.match(texts(r), /service app .*uses the host network/);
  assert.match(texts(judge((x) => (app(x).HostConfig.NetworkMode = 'container:abc'))), /shares another container's network/);
});

test('a published port on a service is not sealed, and the door is the only one allowed to publish', () => {
  const r = judge((x) => (app(x).HostConfig.PortBindings = { '4010/tcp': [{ HostIp: '', HostPort: '4010' }] }));
  assert.match(texts(r), /service app .*publishes port 4010 to the host/);
  assert.match(texts(judge((x) => (app(x).HostConfig.PublishAllPorts = true))), /publishes every port it exposes/);
  assert.match(texts(judge((x) => (doorBox(x).HostConfig.PortBindings['9999/tcp'] = [{ HostIp: '127.0.0.1', HostPort: '0' }]))), /service door .*publishes 9999, which sim.json does not list/);
  assert.match(texts(judge((x) => (doorBox(x).HostConfig.PortBindings['3000/tcp'][0].HostIp = ''))), /an address other than 127.0.0.1/);
});

test('privileged mode is not sealed', () => {
  assert.match(texts(judge((x) => (app(x).HostConfig.Privileged = true))), /service app .*runs privileged/);
});

test('a mounted Docker socket is not sealed, whether it is a bind or a mount', () => {
  assert.match(texts(judge((x) => (app(x).HostConfig.Binds = ['/var/run/docker.sock:/var/run/docker.sock:rw']))), /service app .*mounts the Docker socket/);
  assert.match(texts(judge((x) => (app(x).Mounts = [{ Source: '/var/run/docker.sock', Destination: '/x' }]))), /mounts the Docker socket/);
});

test('a sealed network that is not internal is not sealed', () => {
  const r = judge((x) => (x.network.Internal = false));
  assert.equal(r.sealed, false);
  assert.match(texts(r), /pp-sim-0281ab21_sealed is not marked internal/);
});

test('the door must be the image and command phaseproof wrote, and on the sealed network', () => {
  assert.match(texts(judge((x) => (doorBox(x).Config.Image = 'alpine/socat:1.8.0.3'))), /service door .*not with the image and command phaseproof writes/);
  assert.match(texts(judge((x) => (doorBox(x).Config.Env = ['DOOR_CONF=events {}']))), /not with the image and command/);
  assert.match(texts(judge((x) => delete doorBox(x).NetworkSettings.Networks['pp-sim-0281ab21_sealed'])), /service door is not on the sealed network|service door .*is not on the sealed network/);
  assert.match(texts(judge((x) => (doorBox(x).NetworkSettings.Networks.a = doorBox(x).NetworkSettings.Networks.b = {}))), /attached to 3 networks|2 networks besides/);
});

test('nothing created means nothing is sealed', () => {
  assert.match(texts(judge((x) => (x.containers.length = 0))), /no container was created/);
});

test('the probe passes only when all four are blocked and its control got through', () => {
  const blocked = { https: 'blocked', dns: 'blocked', host: 'blocked', door: 'blocked', control: 'open' };
  assert.deepEqual(probeProblems({ results: blocked }), []);
  assert.deepEqual(probeProblems({ results: { ...blocked, dns: 'open' } }), ['a DNS lookup of an outside name got through']);
  assert.match(probeProblems({ results: { ...blocked, control: 'blocked' } })[0], /could not reach the door\), so it proves nothing/);
  assert.match(probeProblems({ results: { ...blocked, https: 'broken' } })[0], /no clear answer for https/);
  assert.match(probeProblems({ results: {}, error: 'no such image' })[0], /no such image/);
});

test('the probe runs in a throwaway container on the sealed network alone, with a name of its own', async () => {
  const fake = fakeDocker();
  const restore = useDocker(fake.fn);
  try {
    const { results } = await runProbe('/', { project: 'pp-sim-0281ab21', hostPort: 34567, doorPort: 3000 });
    assert.equal(results.control, 'open');
  } finally {
    restore();
  }
  const run = fake.calls.find((c) => c.startsWith('run '));
  assert.match(run, /--rm --name pp-sim-0281ab21-probe --network pp-sim-0281ab21_sealed --add-host host\.docker\.internal:host-gateway --entrypoint sh curlimages\/curl:8\.24\.0/);
  assert.equal(run.split(' --network ').length, 2);
});

async function up(t, { mutate, ...opts } = {}) {
  const root = approvedProject(t);
  put(root, 'sim/sim.json', JSON.stringify(MANIFEST));
  put(root, 'sim/compose.sim.yml', 'services: {}\n');
  const fake = fakeDocker({ project: projectName(root), mutate, ...opts });
  const restore = useDocker(fake.fn);
  t.after(restore);
  const r = await cliAsync(root, 'sim', 'up');
  const record = existsSync(join(root, '.phaseproof/runs/phase-01-sim.json')) ? JSON.parse(readFileSync(join(root, '.phaseproof/runs/phase-01-sim.json'), 'utf8')) : null;
  return { root, fake, r, record };
}

test('the honest twin: a clean stack comes up sealed, and the record says so', async (t) => {
  const { r, record, fake } = await up(t);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /network: sealed/);
  assert.match(r.out, /door: app http:\/\/127\.0\.0\.1:34567/);
  assert.equal(record.sealed, true);
  assert.deepEqual(record.probe, { https: 'blocked', dns: 'blocked', host: 'blocked', door: 'blocked', control: 'open' });
  assert.deepEqual(record.containers.map((c) => c.service).sort(), ['app', 'door']);
  assert.equal(record.network, `${record.project}_sealed`);
  assert.match(record.project, /^pp-sim-[0-9a-f]{8}$/);
  assert.ok(fake.started());
});

test('a second network on one service: refused before anything starts, the service is named, nothing is left', async (t) => {
  const { r, record, fake } = await up(t, { mutate: ({ containers }) => (containers[0].NetworkSettings.Networks.other = {}) });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /not sealed, and nothing was started/);
  assert.match(r.err, /service app .*is attached to other/);
  assert.match(r.err, /Everything was removed/);
  assert.equal(fake.started(), false);
  assert.ok(!fake.calls.some((c) => c.includes(' start')), 'start was never issued');
  assert.ok(fake.calls.some((c) => c.startsWith('rm -f -v')), 'the created containers were removed');
  assert.equal(record.sealed, false);
  assert.match(record.reasons[0], /service app/);
});

test('a leak found by the probe tears everything down and says which one got through', async (t) => {
  const { r, record, fake } = await up(t, { probe: 'https=open\ndns=blocked\nhost=blocked\ndoor=blocked\ncontrol=open\n' });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /not sealed: an HTTPS request to the internet got through/);
  assert.equal(record.sealed, false);
  assert.ok(fake.calls.some((c) => c.startsWith('rm -f -v')));
});

test('a probe that could not run its checks is not a pass', async (t) => {
  const { r, record } = await up(t, { probe: 'https=broken\n' });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /the probe could not run its checks/);
  assert.equal(record.sealed, false);
});
