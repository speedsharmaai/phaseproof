// What a run takes away with it when it is stopped.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { put, tempProject } from './helpers';
import { registerCleanup } from '../src/sim/io/scenarios/run-cleanup';
import { composeFile } from '../src/sim/io';
import { openJournal } from '../src/sim/io/environment/up-record';
import { recordFile } from '../src/sim/io/environment/records';

const rig = (t: TestContext) => {
  const root = tempProject(t);
  const calls = [];
  const steps = new Map();
  const taken = [];
  const stopper = {
    on: (name: string, step) => {
      steps.set(name, step);
      return () => taken.push(name);
    },
  };
  const sync = (args) => {
    calls.push(args.join(' '));
    return { status: 0, stdout: args[0] === 'ps' ? 'left\n' : '', stderr: '' };
  };
  const plan = { machine: { root, stopper, docker: { sync } }, project: 'pp-x', runId: 'mine' };
  return { root, plan, calls, steps, taken };
};

test('every thing a run makes has its step, and all are taken back together', (t) => {
  const { plan, steps, taken } = rig(t);
  const stopGuard = registerCleanup(plan, { worktree: null, faults: null });
  assert.deepEqual([...steps.keys()], ['keys', 'faults', 'stamp', 'teardown', 'worktree']);
  assert.deepEqual(taken, []);
  stopGuard();
  assert.deepEqual(taken, [...steps.keys()]);
});

test('the steps remove the file with the keys, undo faults, stamp the record, tear down and remove the worktree', (t) => {
  const { root, plan, calls, steps } = rig(t);
  const done = [];
  const held = { worktree: null, faults: null };
  registerCleanup(plan, held);
  // Made after the steps were registered, as a run does it.
  held.faults = { undoAll: (why) => done.push(`faults ${why}`) };
  held.worktree = { remove: () => done.push('worktree') };
  put(root, composeFile(root).slice(root.length + 1), '{}');
  openJournal(root, 'pp-x', 'mine').save({});
  steps.get('keys')();
  assert.equal(existsSync(composeFile(root)), false);
  steps.get('faults')();
  steps.get('stamp')();
  assert.ok(JSON.parse(readFileSync(recordFile(root), 'utf8')).interrupted);
  const left = steps.get('teardown')();
  assert.ok(
    calls.some((call) => call.startsWith('rm -f -v pp-x')),
    'the probe',
  );
  assert.ok(
    calls.filter((call) => call.includes('label=com.docker.compose.project=pp-x')).length >= 4,
  );
  assert.equal(left, 1, 'what could not be removed is counted');
  steps.get('worktree')();
  assert.deepEqual(done, ['faults interrupt', 'worktree']);
});
