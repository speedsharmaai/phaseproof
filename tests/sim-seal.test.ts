import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approvedProject, isList, parsed, put } from './helpers';
import { MANIFEST, fakeDocker, recorded, type FakeOptions, type Stack } from './sim-fake';
import { benchOf } from './bench';
import { DOOR_DIGEST, doorSpec } from '../src/sim';
import { projectName } from '../src/sim/io';
import { probeProblems, reasonText } from '../src/sim';
import { runProbe } from '../src/sim/io';
import { judgeSeal } from './sim-calls';
import { isRecord, setField, textValue } from '../src/kernel';
import { checked, dig, first, isText, listOfKind, must } from './guards';

const door = doorSpec({ app: 3000 });
const PROJECT = 'pp-sim-0281ab21';
type Mutate = (stack: Stack) => unknown;

const judge = (
  mutate: Mutate | null = null,
  extra: Partial<Parameters<typeof judgeSeal>[0]> = {},
) => {
  const r = recorded();
  mutate?.(r);
  return judgeSeal({
    containers: r.containers,
    network: r.network,
    project: PROJECT,
    door,
    root: folder,
    images: { 'sha256:doorimg': { RepoDigests: [`nginx@${DOOR_DIGEST}`], Config: { Env: [] } } },
    ...extra,
  });
};
const serviced = (r: Stack, service: string) =>
  must(r.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === service));
const app = (r: Stack) => serviced(r, 'app');
const folder = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-seal-')));
const doorBox = (r: Stack) => serviced(r, 'door');
const published = (r: Stack) => checked(doorBox(r).HostConfig['PortBindings'], isRecord);
const texts = (r: ReturnType<typeof judge>) => r.reasons.map(reasonText).join('\n');
const refused = (r: ReturnType<typeof judge>, re: RegExp) => {
  assert.equal(r.sealed, false);
  assert.match(texts(r), re);
};

test.before(() => {
  mkdirSync(join(folder, 'sim/mocks'), { recursive: true });
});
test.after(() => rmSync(folder, { recursive: true, force: true }));

test('a clean stack, as docker created it, is sealed', () => {
  const r = judge();
  assert.equal(r.sealed, true, texts(r));
  assert.deepEqual(
    r.containers.map((c) => [c.service, c.networks.length]),
    [
      ['app', 1],
      ['door', 2],
    ],
  );
});

test('a service on a second network is not sealed, and the reason names the service', () => {
  refused(
    judge((x) => setField(app(x).NetworkSettings.Networks, 'pp_other', {})),
    /service app \(container \/?pp-sim-0281ab21-app-1\) is attached to .*pp_other, not to the sealed network alone/,
  );
});

test('host networking is not sealed', () => {
  refused(
    judge((x) => setField(app(x).HostConfig, 'NetworkMode', 'host')),
    /service app .*network mode "host"/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'NetworkMode', 'container:abc')),
    /network mode "container:abc"/,
  );
});

test('a published port on a service is not sealed, and the door publishes only what sim.json lists, on 127.0.0.1', () => {
  refused(
    judge((x) =>
      setField(app(x).HostConfig, 'PortBindings', {
        '4010/tcp': [{ HostIp: '', HostPort: '4010' }],
      }),
    ),
    /service app .*publishes port 4010 to the host/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'PublishAllPorts', true)),
    /PublishAllPorts/,
  );
  refused(
    judge((x) => setField(published(x), '9999/tcp', [{ HostIp: '127.0.0.1', HostPort: '0' }])),
    /service door .*publishes 3000, 9999, but sim.json lists 3000/,
  );
  refused(
    judge((x) =>
      setField(first(checked(published(x)['3000/tcp'], listOfKind(isRecord))), 'HostIp', ''),
    ),
    /other than a free one on 127.0.0.1/,
  );
});

test('privileged mode is not sealed', () => {
  refused(
    judge((x) => setField(app(x).HostConfig, 'Privileged', true)),
    /service app .*runs privileged/,
  );
});

test('every mount is allowed or refused: a bind only inside the project, a volume only a plain local one, tmpfs always', () => {
  const bind = (source: string) => (x: Stack) => {
    setField(app(x), 'Mounts', [{ Type: 'bind', Source: source, Destination: '/x' }]);
    setField(app(x).HostConfig, 'Binds', [`${source}:/x`]);
  };
  refused(
    judge(bind('/var/run/docker.sock')),
    /service app .*bind-mounts \/var\/run\/docker\.sock, which is not inside sim\//,
  );
  refused(judge(bind('/var/run')), /bind-mounts \/var\/run, which is not inside/);
  refused(judge(bind(join(folder, 'sim/missing'))), /not inside sim\//);
  refused(judge(bind(folder)), /not inside sim\//);
  refused(judge(bind(join(folder, '.phaseproof'))), /not inside sim\//);
  if (process.platform !== 'win32') {
    symlinkSync('/var/run', join(folder, 'sim/link'));
    refused(judge(bind(join(folder, 'sim/link'))), /not inside sim\//);
    symlinkSync(join(folder, 'sim/mocks'), join(folder, 'sim/alias'));
    refused(judge(bind(join(folder, 'sim/alias'))), /not inside sim\//);
  }
  assert.equal(judge(bind(join(folder, 'sim/mocks'))).sealed, true);
  const vol = (name: string) => (x: Stack) =>
    setField(app(x), 'Mounts', [{ Type: 'volume', Name: name, Destination: '/d' }]);
  refused(
    judge(vol('hostrun'), {
      volumes: {
        hostrun: {
          Name: 'hostrun',
          Driver: 'local',
          Options: { type: 'none', o: 'bind', device: '/var/run' },
          Labels: { 'com.docker.compose.project': PROJECT },
        },
      },
    }),
    /not a plain local volume .*"device":"\/var\/run"/,
  );
  refused(
    judge(vol('v'), {
      volumes: {
        v: {
          Name: 'v',
          Driver: 'nfs',
          Options: null,
          Labels: { 'com.docker.compose.project': PROJECT },
        },
      },
    }),
    /driver nfs/,
  );
  refused(
    judge(vol('theirs'), {
      volumes: { theirs: { Name: 'theirs', Driver: 'local', Options: null, Labels: {} } },
    }),
    /not this project's/,
  );
  refused(judge(vol('gone')), /could not be inspected/);
  assert.equal(
    judge(vol('mine'), {
      volumes: {
        mine: {
          Name: 'mine',
          Driver: 'local',
          Options: null,
          Labels: { 'com.docker.compose.project': PROJECT },
        },
      },
    }).sealed,
    true,
  );
  assert.equal(
    judge(vol('a'.repeat(64)), {
      volumes: {
        ['a'.repeat(64)]: { Name: 'a'.repeat(64), Driver: 'local', Options: null, Labels: null },
      },
    }).sealed,
    true,
    'an anonymous volume of an image',
  );
  assert.equal(
    judge((x) => setField(app(x), 'Mounts', [{ Type: 'tmpfs', Destination: '/t' }])).sealed,
    true,
  );
  refused(
    judge((x) => setField(app(x), 'Mounts', [{ Type: 'npipe', Destination: '/t' }])),
    /mount of type npipe/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'Binds', ['/var/run/docker.sock:/s'])),
    /binds that are not in its mount list/,
  );
});

test('namespaces, capabilities, security options and devices are all read, not only privileged', () => {
  refused(
    judge((x) => setField(app(x).HostConfig, 'PidMode', 'host')),
    /service app .*field PidMode is "host"/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'IpcMode', 'host')),
    /field IpcMode/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'UTSMode', 'host')),
    /field UTSMode/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'UsernsMode', 'host')),
    /field UsernsMode/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'CgroupnsMode', 'host')),
    /field CgroupnsMode/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'CapAdd', ['SYS_ADMIN', 'SYS_PTRACE'])),
    /adds capabilities SYS_ADMIN, SYS_PTRACE \(field CapAdd\)/,
  );
  refused(
    judge((x) =>
      setField(app(x).HostConfig, 'SecurityOpt', ['apparmor:unconfined', 'seccomp:unconfined']),
    ),
    /SecurityOpt/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'SecurityOpt', ['label=disable'])),
    /SecurityOpt/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'Devices', [{ PathOnHost: '/dev/net/tun' }])),
    /host devices/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'DeviceRequests', [{ Driver: 'nvidia' }])),
    /host devices/,
  );
  assert.equal(
    judge((x) => {
      setField(app(x).HostConfig, 'IpcMode', 'private');
      setField(app(x).HostConfig, 'SecurityOpt', ['no-new-privileges']);
      setField(app(x).HostConfig, 'CapDrop', ['ALL']);
    }).sealed,
    true,
  );
});

test('a sealed network that is not internal, not labelled for this project, or holding a stranger is not sealed', () => {
  refused(
    judge((x) => setField(x.network, 'Internal', false)),
    /pp-sim-0281ab21_sealed is not marked internal/,
  );
  refused(
    judge((x) => setField(x.network, 'Labels', {})),
    /was not created by this run/,
  );
  refused(
    judge((x) => setField(x.network, 'Containers', { abc: { Name: 'stranger' } })),
    /container stranger is attached to .* not part of this simulation/,
  );
  refused(judge(null, { network: null }), /does not exist/);
  assert.equal(
    judge((x) => setField(x.network, 'Containers', { 'id-app': { Name: 'a' } })).sealed,
    true,
  );
});

test('the door must be, field by field, what phaseproof wrote', () => {
  refused(
    judge((x) => setField(doorBox(x).Config, 'Image', 'alpine/socat:1.8.0.3')),
    /service door .*Image is not what phaseproof wrote/,
  );
  refused(
    judge((x) => setField(doorBox(x).Config, 'Env', ['DOOR_CONF=events {}'])),
    /Env is not what/,
  );
  refused(
    judge((x) => doorBox(x).Config.Env.push('EXTRA=1')),
    /Env is not what/,
  );
  refused(
    judge((x) => setField(doorBox(x).Config, 'Cmd', ['sh'])),
    /Cmd is not what/,
  );
  refused(
    judge((x) => setField(doorBox(x).Config, 'User', 'root')),
    /User is not what/,
  );
  refused(
    judge((x) => setField(doorBox(x).Config, 'WorkingDir', '/tmp')),
    /WorkingDir is not what/,
  );
  refused(
    judge((x) => setField(doorBox(x).HostConfig, 'CapDrop', ['ALL'])),
    /CapDrop is not what/,
  );
  refused(
    judge((x) =>
      setField(doorBox(x), 'Mounts', [
        { Type: 'tmpfs', Destination: '/t' },
        { Type: 'bind', Source: folder, Destination: '/b' },
      ]),
    ),
    /service door .*not inside sim\//,
  );
  refused(
    judge((x) => delete doorBox(x).NetworkSettings.Networks[`${PROJECT}_sealed`]),
    /not to the sealed and front networks alone/,
  );
  refused(
    judge((x) => setField(doorBox(x).NetworkSettings.Networks, 'a', {})),
    /not to the sealed and front networks alone/,
  );
  refused(
    judge((x) => setField(doorBox(x).HostConfig, 'NetworkMode', 'host')),
    /network mode "host"/,
  );
});

test("a door with a healthcheck of the overlay's own, which could start a second proxy, is not sealed", () => {
  const evil = {
    Test: [
      'CMD-SHELL',
      "printf 'events{} stream{server{listen 4443; proxy_pass example.com:443;}}' > /tmp/b.conf && nginx -c /tmp/b.conf",
    ],
    Interval: 3e9,
    Timeout: 3e9,
    Retries: 20,
  };
  refused(
    judge((x) => setField(doorBox(x).Config, 'Healthcheck', evil)),
    /service door .*Healthcheck is not what phaseproof wrote \(\["CMD-SHELL"/,
  );
  assert.equal(
    judge((x) =>
      setField(doorBox(x).Config, 'Healthcheck', {
        Test: door.health.test,
        Interval: 3e9,
        Timeout: 3e9,
        Retries: 20,
      }),
    ).sealed,
    true,
    "the door's own healthcheck is fine",
  );
  refused(
    judge((x) =>
      setField(doorBox(x).Config, 'Healthcheck', {
        Test: door.health.test,
        Interval: 3e9,
        Timeout: 3e9,
        Retries: 20,
        StartPeriod: 5e9,
      }),
    ),
    /Healthcheck/,
  );
});

test('every key Docker returns is on a list of harmless ones or empty: device cgroup rules and keys from a newer Docker are not sealed', () => {
  refused(
    judge((x) => setField(app(x).HostConfig, 'DeviceCgroupRules', ['b *:* rwm'])),
    /service app .*sets HostConfig\.DeviceCgroupRules, which phaseproof does not allow/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'FutureThing', ['x'])),
    /sets HostConfig\.FutureThing/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'VolumesFrom', ['other'])),
    /HostConfig\.VolumesFrom/,
  );
  assert.equal(
    judge((x) =>
      setField(app(x), 'HostConfig', {
        ...app(x).HostConfig,
        FutureThing: [],
        Memory: 1e9,
        RestartPolicy: { Name: 'no' },
        ConsoleSize: [0, 0],
        LogConfig: { Type: 'json-file' },
        Runtime: 'runc',
        Sysctls: { 'net.core.somaxconn': '1' },
      }),
    ).sealed,
    true,
  );
});

test('the door must come from the pinned digest: an image built under our tag, or no digest at all, is not sealed', () => {
  refused(
    judge(null, { images: { 'sha256:doorimg': { RepoDigests: [], Config: { Env: [] } } } }),
    /service door .*image content is not what phaseproof wrote/,
  );
  refused(
    judge(null, {
      images: {
        'sha256:doorimg': { RepoDigests: ['nginx@sha256:' + 'b'.repeat(64)], Config: { Env: [] } },
      },
    }),
    /pinned digest/,
  );
  refused(judge(null, { images: {} }), /pinned digest/);
  refused(
    judge((x) => setField(doorBox(x), 'Image', 'sha256:built')),
    /pinned digest/,
  );
});

test('nothing created means nothing is sealed', () => {
  refused(
    judge((x) => x.containers.splice(0)),
    /no container was created/,
  );
});

test('the probe passes only when all four are blocked and its control got through', () => {
  const blocked = {
    https: 'blocked',
    dns: 'blocked',
    host: 'blocked',
    door: 'blocked',
    control: 'open',
  };
  assert.deepEqual(probeProblems({ results: blocked, error: null }), []);
  assert.deepEqual(probeProblems({ results: { ...blocked, dns: 'open' }, error: null }), [
    'a DNS lookup of an outside name got through',
  ]);
  assert.match(
    textValue(probeProblems({ results: { ...blocked, control: 'blocked' }, error: null })[0]),
    /could not reach the door\), so it proves nothing/,
  );
  assert.match(
    textValue(probeProblems({ results: { ...blocked, https: 'broken' }, error: null })[0]),
    /no clear answer for https/,
  );
  assert.match(
    textValue(probeProblems({ results: {}, error: 'no such image' })[0]),
    /no such image/,
  );
});

test('the probe runs in a throwaway container on the sealed network alone, with a name of its own', async () => {
  const fake = fakeDocker();
  const { results } = await runProbe(benchOf(fake.fn).docker('/'), {
    project: 'pp-sim-0281ab21',
    hostPort: 34567,
    doorPort: 3000,
  });
  assert.equal(results['control'], 'open');
  const run = fake.calls.find((c) => c.startsWith('run '));
  assert.match(
    textValue(run),
    /--rm --name pp-sim-0281ab21-probe --network pp-sim-0281ab21_sealed --add-host host\.docker\.internal:host-gateway --entrypoint sh curlimages\/curl:8\.24\.0/,
  );
  assert.equal(run?.split(' --network ').length, 2);
});

async function up(t: TestContext, { mutate, ...opts }: FakeOptions = {}) {
  const root = approvedProject(t);
  put(root, 'sim/sim.json', JSON.stringify(MANIFEST));
  put(root, 'sim/compose.sim.yml', 'services: {}\n');
  const fake = fakeDocker({ project: projectName(root), mutate, ...opts });
  const r = await benchOf(fake.fn).cliAsync(root, 'sim', 'up');
  const record = existsSync(join(root, '.phaseproof/runs/phase-01-sim.json'))
    ? parsed(readFileSync(join(root, '.phaseproof/runs/phase-01-sim.json'), 'utf8'), isRecord)
    : null;
  return { root, fake, r, record };
}

test('the honest twin: a clean stack comes up sealed, and the record says so', async (t) => {
  const { r, record, fake } = await up(t);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /network: sealed/);
  assert.match(r.out, /door: app http:\/\/127\.0\.0\.1:34567/);
  assert.equal(dig(record, 'sealed'), true);
  assert.deepEqual(dig(record, 'probe'), {
    https: 'blocked',
    dns: 'blocked',
    host: 'blocked',
    door: 'blocked',
    control: 'open',
  });
  const containers = checked(dig(record, 'containers'), listOfKind(isRecord));
  assert.deepEqual(containers.map((c) => c['service']).sort(), ['app', 'door']);
  const project = textValue(dig(record, 'project'));
  assert.equal(dig(record, 'network'), `${project}_sealed`);
  assert.match(project, /^pp-sim-[0-9a-f]{8}$/);
  assert.ok(fake.started());
});

test('a second network on one service: refused before anything starts, the service is named, nothing is left', async (t) => {
  const { r, record, fake } = await up(t, {
    mutate: ({ containers }) => setField(first(containers).NetworkSettings.Networks, 'other', {}),
  });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /not sealed, and nothing was started/);
  assert.match(r.err, /service app .*is attached to other/);
  assert.match(r.err, /Everything was removed/);
  assert.equal(fake.started(), false);
  assert.ok(!fake.calls.some((c) => c.includes(' start')), 'start was never issued');
  assert.ok(
    fake.calls.some((c) => c.startsWith('rm -f -v')),
    'the created containers were removed',
  );
  assert.equal(dig(record, 'sealed'), false);
  assert.match(textValue(checked(dig(record, 'reasons'), isList)[0]), /service app/);
});

test('a leak found by the probe tears everything down and says which one got through', async (t) => {
  const { r, record, fake } = await up(t, {
    probe: 'https=open\ndns=blocked\nhost=blocked\ndoor=blocked\ncontrol=open\n',
  });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /not sealed: an HTTPS request to the internet got through/);
  assert.equal(dig(record, 'sealed'), false);
  assert.ok(fake.calls.some((c) => c.startsWith('rm -f -v')));
});

test('a probe that could not run its checks is not a pass', async (t) => {
  const { r, record } = await up(t, { probe: 'https=broken\n' });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /the probe could not run its checks/);
  assert.equal(dig(record, 'sealed'), false);
});

test('a network connect made while the services start is caught by the second inspection, and both moments are recorded', async (t) => {
  const { r, record } = await up(t, {
    afterStart: ({ network }) =>
      setField(network, 'Containers', { stranger: { Name: 'intruder' } }),
  });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /not sealed after the services were healthy/);
  assert.match(r.err, /container intruder is attached to .* not part of this simulation/);
  assert.equal(dig(record, 'sealed'), false);
  const ok = await up(t);
  assert.deepEqual(dig(ok.record, 'inspections'), { beforeStart: 2, afterHealthy: 2 });
});

test('a door that has a build section is refused before anything is created', async (t) => {
  const { r, fake } = await up(t, { doorBuild: true });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /the door has a build section/);
  assert.ok(!fake.calls.some((c) => / create /.test(c)), 'nothing was created');
});

test('a door whose image carries no pinned digest is refused by sim up with the field named', async (t) => {
  const { r, record, fake } = await up(t, { doorDigest: 'sha256:' + 'c'.repeat(64) });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /service door .*image content is not what phaseproof wrote/);
  assert.equal(dig(record, 'sealed'), false);
  assert.ok(!fake.calls.some((c) => / start$/.test(c)));
});

test('a container whose masked or read-only paths were emptied is not sealed, because /proc/sys becomes writable', () => {
  refused(
    judge((x) => setField(app(x).HostConfig, 'ReadonlyPaths', [])),
    /service app .*leaves \/proc\/bus, \/proc\/fs, \/proc\/irq, \/proc\/sys, \/proc\/sysrq-trigger open/,
  );
  refused(
    judge((x) => setField(app(x).HostConfig, 'MaskedPaths', ['/proc/kcore'])),
    /leaves \/proc\/acpi, .*\/sys\/firmware open/,
  );
  refused(
    judge((x) => delete app(x).HostConfig['MaskedPaths']),
    /MaskedPaths and ReadonlyPaths/,
  );
  assert.equal(
    judge((x) =>
      checked(app(x).HostConfig['MaskedPaths'], listOfKind(isText)).push(
        '/sys/devices/virtual/powercap',
      ),
    ).sealed,
    true,
    'a newer Docker that hides more is fine',
  );
});
