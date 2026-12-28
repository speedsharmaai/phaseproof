// What a run takes away with it when it is stopped.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { put, tempProject } from './helpers';
import { registerCleanup } from '../src/sim/io/scenarios/run-cleanup';
import { composeFile } from '../src/sim/io';
import { openJournal } from '../src/sim/io/environment/up-record';
import { recordFile } from '../src/sim/io/environment/records';
import { isRecord, setField } from '../src/kernel';
import type { Held } from '../src/sim/io/scenarios/run-cleanup';
import type { Plan } from '../src/sim/io/scenarios/run-plan';
import type { StopPhase, StopStep } from '../src/sim/io';
import { benchOf } from './bench';
import { dig, must } from './guards';
import { parsed } from './helpers';
import { machineWith, manifestOf } from './sim-calls';

const rig = (t: TestContext) => {
  const root = tempProject(t);
  const calls: string[] = [];
  const steps = new Map<StopPhase, StopStep>();
  const taken: StopPhase[] = [];
  const on = (name: StopPhase, step: StopStep) => {
    steps.set(name, step);
    return () => {
      taken.push(name);
    };
  };
  const sync = (args: readonly string[]) => {
    calls.push(args.join(' '));
    return { status: 0, stdout: args[0] === 'ps' ? 'left\n' : '', stderr: '' };
  };
  const plan: Plan = {
    machine: machineWith(root, { sync }, { on }),
    project: 'pp-x',
    runId: 'mine',
    manifest: manifestOf({}),
    scenarios: [],
    phase: null,
    approval: null,
    base: null,
    isRequired: false,
    env: benchOf().env(root),
    options: { ref: 'head', images: {}, names: [] },
    tag: 'after',
  };
  const step = (name: StopPhase) => must(steps.get(name), `the ${name} step`)('SIGTERM');
  return { root, plan, calls, steps, taken, step };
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
  const { root, plan, calls, step } = rig(t);
  const done: string[] = [];
  const held: Held = { worktree: null, faults: null };
  registerCleanup(plan, held);
  // Made after the steps were registered, as a run does it.
  setField(held, 'faults', {
    play: () => {},
    playing: () => '',
    log: [],
    active: () => [],
    apply: () => ({}),
    undoAll: (why) => {
      done.push(`faults ${why}`);
      return [];
    },
  });
  setField(held, 'worktree', { tree: '', remove: () => done.push('worktree') });
  put(root, composeFile(root).slice(root.length + 1), '{}');
  openJournal(root, 'pp-x', 'mine').save({});
  step('keys');
  assert.equal(existsSync(composeFile(root)), false);
  step('faults');
  step('stamp');
  assert.ok(dig(parsed(readFileSync(recordFile(root), 'utf8'), isRecord), 'interrupted'));
  const left = step('teardown');
  assert.ok(
    calls.some((call) => call.startsWith('rm -f -v pp-x')),
    'the probe',
  );
  assert.ok(
    calls.filter((call) => call.includes('label=com.docker.compose.project=pp-x')).length >= 4,
  );
  assert.equal(left, 1, 'what could not be removed is counted');
  step('worktree');
  assert.deepEqual(done, ['faults interrupt', 'worktree']);
});
