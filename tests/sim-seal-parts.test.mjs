import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tempProject } from './helpers.mjs';
import * as sim from './internals/sim/seal.mjs';

const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const POSIX = process.platform === 'win32' && 'symbolic links need a privilege on Windows';

const machine = (root, answer) => {
  const calls = [];
  const docker = {
    program: () => 'docker',
    sync: (args) => {
      calls.push(args.join(' '));
      return answer(args) ?? ok();
    },
    run: async (args, options) => {
      calls.push(args.join(' '));
      return answer(args, options) ?? ok();
    },
  };
  return { root, docker, calls };
};

const box = (service, State) => ({ Id: `id-${service}`, Config: { Labels: { 'com.docker.compose.service': service } }, State });
const healthy = { Status: 'running', Health: { Status: 'healthy' } };
test('the probe reads only its own lines and runs in a container named for the project', async () => {
  assert.deepEqual(sim.readProbe('noise\n  https=blocked\r\ndns=open\nhost=maybe\n'), { https: 'blocked', dns: 'open' });
  const m = machine('/x', () => ({ status: 1, stdout: 'https=blocked\n', stderr: 'boom' }));
  const probe = await sim.runProbe(m.docker, { project: 'p', hostPort: '1', doorPort: 2 });
  assert.deepEqual(probe, { results: { https: 'blocked' }, error: 'boom' });
  assert.match(m.calls[0], /^run --rm --name p_probe|^run --rm --name \S+ --network p_sealed/);
  assert.match(m.calls[0], / sh 1 2$/);
  assert.match(sim.probeProblems(probe).join(), /proves nothing/);
});
test('a docker call that does not finish is tried once more and then is an error', (t) => {
  let calls = 0;
  const once = machine(tempProject(t), () => (calls++ ? ok('x') : { status: 1, stdout: '', stderr: 'slow' }));
  assert.equal(sim.must(once, ['ps', '-a']).stdout, 'x');
  const never = machine(tempProject(t), () => ({ status: 1, stdout: '', stderr: 'slow' }));
  assert.throws(() => sim.must(never, ['ps', '-a']), /docker ps -a did not finish \(exit 1\): slow/);
  assert.equal(never.calls.length, 2);
});
test('a bind is clean only inside sim/ with no link on the way', { skip: POSIX }, (t) => {
  const root = tempProject(t);
  mkdirSync(join(root, 'sim', 'data'), { recursive: true });
  mkdirSync(join(root, 'src'));
  symlinkSync(join(root, 'src'), join(root, 'sim', 'way'));
  assert.equal(sim.isCleanBind(root, join(root, 'sim', 'data')), true);
  assert.equal(sim.isCleanBind(root, join(root, 'sim', 'way')), false);
  assert.equal(sim.isCleanBind(root, join(root, 'sim', 'gone')), false);
  assert.equal(sim.isCleanBind(root, join(root, 'src')), false);
  assert.equal(sim.isCleanBind(root, join(root, 'sim', '..', 'src')), false);
  assert.equal(sim.isCleanBind(root, undefined), false);
});

const seal = (over) => sim.judgeSeal({ containers: [], network: null, project: 'p', door: {}, images: {}, volumes: {}, isCleanBind: () => false, ...over });

test('a seal with nothing inspected is not sealed, and each reason reads as a sentence', () => {
  const judged = seal({});
  assert.equal(judged.sealed, false);
  assert.deepEqual(judged.reasons.map(sim.reasonText), ['the network p_sealed does not exist', 'no container was created, so there is nothing to inspect']);
  assert.equal(sim.reasonText({ container: 'c', service: 's', reason: 'r' }), 'service s (container c) r');
  assert.throws(() => seal({ containers: [{ ...box('app', healthy), Mounts: 5 }] }), TypeError);
  const bad = seal({ containers: [{ ...box('app', healthy), Mounts: 'x' }] });
  assert.match(bad.reasons.map((r) => r.reason).join('\n'), /has a mount of type undefined/);
});
