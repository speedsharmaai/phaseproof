import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tempProject } from './helpers';
import { readProbe } from '../src/sim/environment/probe';
import { runProbe, must, isCleanBind } from '../src/sim/io';
import { doorSpec, probeProblems, judgeSeal, reasonText } from '../src/sim';
import { first } from './guards';
import type { DockerResult } from '../src/sim';
import type { Docker } from '../src/sim/io';
import { machineWith } from './sim-calls';

const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const POSIX = process.platform === 'win32' && 'symbolic links need a privilege on Windows';

type Answer = (args: readonly string[], options?: object) => DockerResult | undefined;

const machine = (root: string, answer: Answer) => {
  const calls: string[] = [];
  const docker: Partial<Docker> = {
    sync: (args) => {
      calls.push(args.join(' '));
      return answer(args) ?? ok();
    },
    run: async (args, options) => {
      calls.push(args.join(' '));
      return answer(args, options) ?? ok();
    },
  };
  return { ...machineWith(root, docker), calls };
};

const box = (service: string, State: object) => ({
  Id: `id-${service}`,
  Config: { Labels: { 'com.docker.compose.service': service } },
  State,
});
const healthy = { Status: 'running', Health: { Status: 'healthy' } };
test('the probe reads only its own lines and runs in a container named for the project', async () => {
  assert.deepEqual(readProbe('noise\n  https=blocked\r\ndns=open\nhost=maybe\n'), {
    https: 'blocked',
    dns: 'open',
  });
  const m = machine('/x', () => ({ status: 1, stdout: 'https=blocked\n', stderr: 'boom' }));
  const probe = await runProbe(m.docker, { project: 'p', hostPort: '1', doorPort: 2 });
  assert.deepEqual(probe, { results: { https: 'blocked' }, error: 'boom' });
  assert.match(first(m.calls), /^run --rm --name p_probe|^run --rm --name \S+ --network p_sealed/);
  assert.match(first(m.calls), / sh 1 2$/);
  assert.match(probeProblems(probe).join(), /proves nothing/);
});
test('a docker call that does not finish is tried once more and then is an error', (t) => {
  const asked: number[] = [];
  const once = machine(tempProject(t), () =>
    asked.push(1) > 1 ? ok('x') : { status: 1, stdout: '', stderr: 'slow' },
  );
  assert.equal(must(once, ['ps', '-a']).stdout, 'x');
  const never = machine(tempProject(t), () => ({ status: 1, stdout: '', stderr: 'slow' }));
  assert.throws(() => must(never, ['ps', '-a']), /docker ps -a did not finish \(exit 1\): slow/);
  assert.equal(never.calls.length, 2);
});
test('a bind is clean only inside sim/ with no link on the way', { skip: POSIX }, (t) => {
  const root = tempProject(t);
  mkdirSync(join(root, 'sim', 'data'), { recursive: true });
  mkdirSync(join(root, 'src'));
  symlinkSync(join(root, 'src'), join(root, 'sim', 'way'));
  assert.equal(isCleanBind(root, join(root, 'sim', 'data')), true);
  assert.equal(isCleanBind(root, join(root, 'sim', 'way')), false);
  assert.equal(isCleanBind(root, join(root, 'sim', 'gone')), false);
  assert.equal(isCleanBind(root, join(root, 'src')), false);
  assert.equal(isCleanBind(root, join(root, 'sim', '..', 'src')), false);
  assert.equal(isCleanBind(root, undefined), false);
});

const seal = (over: Partial<Parameters<typeof judgeSeal>[0]>) =>
  judgeSeal({
    containers: [],
    network: null,
    project: 'p',
    door: doorSpec({}),
    images: {},
    volumes: {},
    isCleanBind: () => false,
    ...over,
  });

test('a seal with nothing inspected is not sealed, and each reason reads as a sentence', () => {
  const judged = seal({});
  assert.equal(judged.sealed, false);
  assert.deepEqual(judged.reasons.map(reasonText), [
    'the network p_sealed does not exist',
    'no container was created, so there is nothing to inspect',
  ]);
  assert.equal(
    reasonText({ container: 'c', service: 's', reason: 'r' }),
    'service s (container c) r',
  );
  assert.throws(() => seal({ containers: [{ ...box('app', healthy), Mounts: 5 }] }), TypeError);
  const bad = seal({ containers: [{ ...box('app', healthy), Mounts: 'x' }] });
  assert.match(bad.reasons.map((r) => r.reason).join('\n'), /has a mount of type undefined/);
});
