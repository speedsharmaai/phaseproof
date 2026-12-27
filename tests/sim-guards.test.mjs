// What nothing else notices when it breaks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as sim from './internals/sim/guards.mjs';
import { commitAll, git, gitProject, put, tempProject } from './helpers.mjs';

test('the temporary checkout runs no git hook of the user, and its folder goes with it', (t) => {
  const root = gitProject(t);
  put(root, 'a.txt', 'one\n');
  commitAll(root);
  const marker = join(root, 'hook-ran').replaceAll('\\', '/');
  chmodSync(put(root, '.git/hooks/post-checkout', `#!/bin/sh\necho ran > '${marker}'\n`), 0o755);
  const worktree = sim.addWorktree(root, 'HEAD');
  assert.equal(readFileSync(join(worktree.tree, 'a.txt'), 'utf8').trim(), 'one');
  assert.equal(existsSync(marker), false);
  worktree.remove();
  assert.equal(existsSync(dirname(worktree.tree)), false);
  assert.equal(git(root, 'worktree', 'list').trim().split('\n').length, 1);
});

test('a base commit that is not text is not checked out', (t) => {
  const root = gitProject(t);
  assert.throws(() => sim.addWorktree(root, 1234567), TypeError);
  assert.equal(git(root, 'worktree', 'list').trim().split('\n').length, 1);
});

const box = (service, health) => ({
  Id: `id-${service}`,
  Config: { Labels: { 'com.docker.compose.service': service } },
  State: { Status: 'running', Health: { Status: health } },
});

// A clock that moves ten seconds each time the start waits for the next look.
const startRig = (t, healthyAfterMs) => {
  const clock = { now: 0 };
  t.mock.method(Date, 'now', () => clock.now);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answer = (stdout) => ({ status: 0, stdout, stderr: '' });
  const sync = (args) => {
    if (args[0] === 'ps') return answer(args.includes('-q') ? 'app\ndoor\n' : '');
    if (args[0] !== 'inspect') return answer('');
    const health = clock.now >= healthyAfterMs ? 'healthy' : 'starting';
    return answer(JSON.stringify([box('app', health), box(sim.DOOR, 'healthy')]));
  };
  const settle = async () => {
    clock.now += 10_000;
    t.mock.timers.tick(1000);
  };
  const machine = { root: tempProject(t), docker: { sync, run: async () => answer('') }, stopper: { settle } };
  const journal = { record: () => ({ reasons: [] }), save: () => {} };
  const manifest = { services: { app: { health: 'healthcheck' } } };
  return { clock, up: { machine, project: 'pp-x', abort: new AbortController(), seconds: 60, manifest, out: () => {}, journal } };
};

test('a service is given the seconds sim.json says to become healthy', async (t) => {
  const { clock, up } = startRig(t, 50_000);
  await sim.startAndWait(up, 'f.json');
  assert.equal(clock.now, 50_000);
});

test('a service still starting after those seconds ends the start', async (t) => {
  const { clock, up } = startRig(t, Infinity);
  await assert.rejects(sim.startAndWait(up, 'f.json'), /service app was still starting after 60 seconds/);
  assert.equal(clock.now, 70_000);
});

test('a condition that holds only after the time the scenario allows does not pass', async (t) => {
  const clock = { now: 0 };
  t.mock.method(Date, 'now', () => clock.now);
  const run = async () => {
    clock.now += 1500;
    return { status: 0, stdout: '', stderr: '' };
  };
  const context = { machine: { root: tempProject(t), stopper: sim.createStopper(() => {}), docker: { run } }, file: 'f.json' };
  const step = { within: 1, poll: { kind: 'run', service: 'app', argv: ['x'] } };
  await assert.rejects(sim.wait(context, step, {}), /held, but after the 1 seconds/);
});

test('a noise rule covers the capture and scenario it names, and no other', () => {
  const seen = (v) => ({ call: { v } });
  const compared = { name: 'a', captures: [seen(1), seen(1), seen(2)], screens: [] };
  for (const other of [{ capture: 'other' }, { scenario: 'b' }, { field: 'w' }]) {
    const rule = { scenario: 'a', capture: 'call', field: 'v', rule: 'ignore', ...other };
    assert.equal(sim.verdictOf(compared, [rule]).status, 'changed');
  }
});
