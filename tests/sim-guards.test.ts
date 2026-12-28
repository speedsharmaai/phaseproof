// What nothing else notices when it breaks.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { addWorktree } from '../src/sim/io/scenarios/run-worktree';
import { DOOR } from '../src/sim/environment/manifest-types';
import { startAndWait } from '../src/sim/io/environment/up-start';
import { wait } from '../src/sim/io/scenarios/perform';
import { verdictOf } from '../src/sim/compare/verdict';
import { commitAll, git, gitProject, put, tempProject } from './helpers';
import type { Judged } from '../src/sim/compare/verdict';
import { doorSpec } from '../src/sim/environment/compose';
import type { NoiseRule } from '../src/sim/environment/manifest-types';
import { openJournal } from '../src/sim/io/environment/up-record';
import type { Up } from '../src/sim/io/environment/up-context';
import { benchOf } from './bench';
import { machineWith, manifestOf, stepContext } from './sim-calls';
import { setField } from '../src/kernel';

test('the temporary checkout runs no git hook of the user, and its folder goes with it', (t) => {
  const root = gitProject(t);
  put(root, 'a.txt', 'one\n');
  commitAll(root);
  const marker = join(root, 'hook-ran').replaceAll('\\', '/');
  chmodSync(put(root, '.git/hooks/post-checkout', `#!/bin/sh\necho ran > '${marker}'\n`), 0o755);
  const worktree = addWorktree(root, 'HEAD');
  assert.equal(readFileSync(join(worktree.tree, 'a.txt'), 'utf8').trim(), 'one');
  assert.equal(existsSync(marker), false);
  worktree.remove();
  assert.equal(existsSync(dirname(worktree.tree)), false);
  assert.equal(git(root, 'worktree', 'list').trim().split('\n').length, 1);
});

test('a base commit that is not text is not checked out', (t) => {
  const root = gitProject(t);
  assert.throws(() => addWorktree(root, 1234567), TypeError);
  assert.equal(git(root, 'worktree', 'list').trim().split('\n').length, 1);
});

const box = (service: string, health: string) => ({
  Id: `id-${service}`,
  Config: { Labels: { 'com.docker.compose.service': service } },
  State: { Status: 'running', Health: { Status: health } },
});

// A clock that moves ten seconds each time the start waits for the next look.
const startRig = (t: TestContext, healthyAfterMs: number) => {
  const clock = { now: 0 };
  t.mock.method(Date, 'now', () => clock.now);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answer = (stdout: string) => ({ status: 0, stdout, stderr: '' });
  const sync = (args: readonly string[]) => {
    if (args[0] === 'ps') return answer(args.includes('-q') ? 'app\ndoor\n' : '');
    if (args[0] !== 'inspect') return answer('');
    const health = clock.now >= healthyAfterMs ? 'healthy' : 'starting';
    return answer(JSON.stringify([box('app', health), box(DOOR, 'healthy')]));
  };
  const settle = async <T>(value: T | Promise<T>): Promise<T> => {
    setField(clock, 'now', clock.now + 10_000);
    t.mock.timers.tick(1000);
    return value;
  };
  const root = tempProject(t);
  const machine = machineWith(root, { sync, run: async () => answer('') }, { settle });
  const manifest = manifestOf({ services: { app: { health: 'healthcheck' } } });
  const up: Up = {
    machine,
    options: {},
    project: 'pp-x',
    door: doorSpec({}),
    abort: new AbortController(),
    seconds: 60,
    manifest,
    out: () => {},
    journal: openJournal(root, 'pp-x', 'run'),
  };
  return { clock, up };
};

test('a service is given the seconds sim.json says to become healthy', async (t) => {
  const { clock, up } = startRig(t, 50_000);
  await startAndWait(up, 'f.json');
  assert.equal(clock.now, 50_000);
});

test('a service still starting after those seconds ends the start', async (t) => {
  const { clock, up } = startRig(t, Infinity);
  await assert.rejects(
    startAndWait(up, 'f.json'),
    /service app was still starting after 60 seconds/,
  );
  assert.equal(clock.now, 70_000);
});

test('a condition that holds only after the time the scenario allows does not pass', async (t) => {
  const clock = { now: 0 };
  t.mock.method(Date, 'now', () => clock.now);
  const run = async () => {
    setField(clock, 'now', clock.now + 1500);
    return { status: 0, stdout: '', stderr: '' };
  };
  const root = tempProject(t);
  const base = stepContext({ bench: benchOf(), root, manifest: {}, dir: root, file: 'f.json' });
  const context = {
    ...base,
    machine: machineWith(root, { run }),
    at: { scenario: 's', label: '1' },
  };
  const step = { within: 1, poll: { kind: 'run', service: 'app', argv: ['x'] } };
  await assert.rejects(wait(context, step, {}), /held, but after the 1 seconds/);
});

test('a noise rule covers the capture and scenario it names, and no other', () => {
  const seen = (v: number) => ({ call: { v } });
  const compared: Judged = { name: 'a', captures: [seen(1), seen(1), seen(2)], screens: [] };
  for (const other of [{ capture: 'other' }, { scenario: 'b' }, { field: 'w' }]) {
    const rule: NoiseRule = {
      scenario: 'a',
      capture: 'call',
      field: 'v',
      rule: 'ignore',
      ...other,
    };
    assert.equal(verdictOf(compared, [rule]).status, 'changed');
  }
});
