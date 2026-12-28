import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvedProject, cli, put, tempProject } from './helpers';
import { asRefusal, toRefusal } from '../src/cli/io/refusals';
import { budgetLine, docsLine, hostsLine, phaseLine, staleScope } from '../src/cli/status-words';
import { changedRoles, initArgs, printed, printedAndRefused, USAGE } from '../src/cli';
import { COMMANDS } from '../src/cli/io/commands';
import { createEngine, machineOf, runEnvOf } from '../src/cli/io/engine';
import { requireActive } from '../src/cli/io/context';
import { textValue } from '../src/kernel';
import { dig, must } from './guards';

const context = () => {
  const said: string[] = [];
  return { said, say: (text: string) => said.push(text), io: {}, engine: createEngine(() => {}) };
};

test('a command returns what to print and its exit code, and prints nothing itself', async (t) => {
  const root = approvedProject(t);
  const given = context();
  const result = await must(COMMANDS['status'])(root, [], given);
  assert.equal(result.code, 0);
  assert.match(textValue(result.out), /^phase 01/);
  assert.deepEqual(given.said, []);
  assert.deepEqual((await must(COMMANDS['hosts'])(root, [], given)).code, 0);
});

test('check hands back what ran together with its refusal', async (t) => {
  const root = approvedProject(t, ['node -e "process.exit(2)"']);
  const result = await must(COMMANDS['check'])(root, [], context());
  assert.equal(result.code, 1);
  assert.match(textValue(result.out), /^ {2}FAIL node/);
  assert.equal(result.err, 'phaseproof: checks failing');
});

test('every command has its line in the usage, and no other name does', () => {
  for (const name of Object.keys(COMMANDS)) {
    assert.match(USAGE, new RegExp(`^  ${name}\\b|\\| ${name}\\b`, 'm'), name);
  }
});

test('outcomes carry the code with the text', () => {
  assert.deepEqual(printed('a'), { out: 'a', code: 0 });
  assert.deepEqual(printedAndRefused('a', 'no'), { out: 'a', err: 'phaseproof: no', code: 1 });
});

test('a name that every object has is not a command', (t) => {
  const root = tempProject(t);
  for (const name of ['toString', 'constructor', 'isPrototypeOf', '__proto__', 'valueOf']) {
    const { code, err } = cli(root, name);
    assert.deepEqual([code, err], [2, cli(root, 'nope').err], name);
  }
});

test('the flags of init take the argument after them, whatever it looks like', () => {
  assert.deepEqual(initArgs(['--check', 'a', '--phase', '2', '--check', 'b']), {
    checks: ['a', 'b'],
    phase: '02',
  });
  assert.deepEqual(initArgs(['--check', '--phase', '02']), { checks: ['--phase'], phase: '01' });
  assert.deepEqual(initArgs(['--check', '', 'x', '--phase']), { checks: [], phase: '01' });
  assert.throws(() => initArgs(['--phase', 'x', '--phase', '2']), /not a phase number: x/);
});

test('roles set changes the role in a new section and keeps what else its entry holds', () => {
  const section = { builder: [{ model: 'haiku', extra: 1 }, 'kept'], other: 2 };
  const next = changedRoles(section, 'set', ['--effort', 'low', 'builder', 'opus']);
  assert.deepEqual(next, {
    builder: [{ model: 'opus', extra: 1, effort: 'low' }, 'kept'],
    other: 2,
  });
  assert.equal(dig(section.builder[0], 'model'), 'haiku');
  assert.deepEqual(changedRoles({}, 'set', ['builder', 'opus']), { builder: { model: 'opus' } });
});

test('roles refuses what it cannot set, in words', () => {
  const refused = (args: string[], wanted: RegExp) =>
    assert.throws(() => changedRoles({}, 'set', args), wanted);
  refused(['builder', 'opus', '--effort'], /--effort needs a level/);
  refused(['builder'], /usage: phaseproof roles set/);
  refused(['x', 'opus'], /x is not a role/);
  refused(['builder', 'x'], /x is not a model/);
  refused(['builder', 'opus', '--effort', 'x'], /x is not an effort level/);
  assert.throws(() => changedRoles({}, 'preset', ['x']), /usage: phaseproof roles preset/);
  assert.throws(() => changedRoles({}, 'x', []), /usage: phaseproof roles \[set/);
  assert.equal(Object.keys(changedRoles({}, 'preset', ['lean'])).length, 7);
});

test('the lines of status', () => {
  assert.equal(phaseLine('01', null, undefined), 'phase 01 (no phase folder yet)');
  assert.equal(
    phaseLine('01', 'a\\phases\\phase-01-x', 'quick'),
    'phase 01 (phase-01-x), approved as quick',
  );
  const docs = { pass: false, reason: 'no review report', blockers: [] };
  assert.equal(docsLine(docs, 'full'), '  docs review  no review report');
  assert.match(docsLine(docs, 'quick'), /skipped, the owner approved it as quick/);
  assert.equal(staleScope([]), 'stale, scope changed since approval');
  assert.equal(
    staleScope(['a', 'b', 'c', 'd']),
    'stale, a, b, c and 1 more changed since approval',
  );
  assert.equal(
    budgetLine({ lines: 5, files: null }, { lines: 6, files: 1 }),
    '  budget       6/5 lines, 1 files, OVER',
  );
  assert.equal(hostsLine(['codex'], []), '  hosts        codex, hook in place');
  assert.equal(hostsLine(['codex'], ['gone', 'more']), '  hosts        codex, NOT IN PLACE: gone');
});

test('a project that is not tracked, or has no phase, stops a command in words', (t) => {
  const root = tempProject(t);
  assert.throws(() => requireActive(root), /not tracked yet/);
  put(root, '.phaseproof/state.json', '{}');
  assert.throws(() => requireActive(root), /no valid phase number/);
  put(root, '.phaseproof/state.json', '{"version":1,"phase":"03"}');
  assert.deepEqual(requireActive(root), { version: 1, phase: '03' });
});

test('an error becomes a refusal with the same words', () => {
  const error = new Error('why');
  assert.equal(toRefusal(error).message, 'why');
  assert.equal(toRefusal(error).cause, error);
  const refusal = toRefusal(error);
  assert.equal(toRefusal(refusal), refusal);
  assert.equal(
    asRefusal(() => 5),
    5,
  );
  assert.throws(
    () =>
      asRefusal(() => {
        throw error;
      }),
    (thrown) => thrown !== error && thrown instanceof Error && thrown.cause === error,
  );
});

test('one stopper is handed to every client of a run', (t) => {
  const root = tempProject(t);
  const engine = createEngine(() => {});
  assert.equal(machineOf(engine, root).stopper, engine.stopper());
  assert.equal(runEnvOf(engine, root).stopper, engine.stopper());
  assert.equal(typeof runEnvOf(engine, root).docker(null).run, 'function');
});
