// The write gate: its verdicts as data, on real projects.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { linkSync, mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { judgeCommand } from '../src/gate/command';
import { ALLOW, refuse } from '../src/gate/refusal';
import { closedState } from '../src/gate/io/closed';
import { judgeCall } from '../src/gate/io/judge';
import { lockOn } from '../src/gate/io/locked';
import { judgeFile } from '../src/gate/io/write';
import { approvedProject, cli, commitAll, gitProject, put, tempProject } from './helpers';
import { dig } from './guards';
import type { Refusal, Verdict } from '../src/gate/refusal';

const kindOf = (verdict: Verdict) => (verdict.allow ? 'allow' : verdict.refusal.kind);

test('a verdict is an allowance or a refusal with its facts', () => {
  assert.deepEqual(ALLOW, { allow: true });
  const refusal: Refusal = { kind: 'record-file', facts: { path: 'a' } };
  assert.deepEqual(refuse(refusal), { allow: false, refusal });
});

test('a command is refused by what it names or runs', () => {
  const cases: [host: string, command: string | undefined, expected: string][] = [
    ['claude', 'cat .phaseproof/gates/phase-01.json', 'record-command'],
    ['codex', 'ls .phaseproof/reviews', 'reviews-command'],
    ['claude', 'ls .phaseproof/reviews', 'allow'],
    ['claude', 'phaseproof approve 01', 'owner-command'],
    ['claude', 'phaseproof sim run --online', 'online-command'],
    ['claude', 'ls', 'allow'],
    ['claude', undefined, 'allow'],
  ];
  for (const [host, command, expected] of cases) {
    assert.equal(kindOf(judgeCommand(host, command)), expected, `${host} ${command}`);
  }
});

test('the owner is told the whole online line, even from the flag alone', () => {
  const typed = (command: string) =>
    dig(judgeCommand('claude', command), 'refusal', 'facts', 'typed');
  assert.equal(typed('npx phaseproof x --online'), 'sim run --online');
  assert.equal(typed('npx phaseproof up --online'), 'sim up --online');
  assert.equal(typed('npx phaseproof up run --online'), 'sim run --online');
  assert.equal(typed('node phaseproof.mjs sim up --online'), 'sim up --online');
});

test('closedState names why code is closed', (t) => {
  const bare = tempProject(t);
  cli(bare, 'init');
  assert.deepEqual(closedState(bare), { kind: 'not-approved', facts: { phase: '01' } });
  put(bare, '.phaseproof/state.json', 'not json');
  assert.deepEqual(closedState(bare), { kind: 'no-phase', facts: {} });

  const root = approvedProject(t);
  assert.equal(closedState(root), null);
  put(root, '.phaseproof/blocks/phase-01.json', '{}');
  assert.equal(closedState(root)?.kind, 'blocked');
});

test('closedState sees a changed scope, changed checks and a passed gate', (t) => {
  const passed = approvedProject(t);
  put(passed, '.phaseproof/gates/phase-01.json', '{}');
  assert.equal(closedState(passed)?.kind, 'gate-passed');

  const stale = approvedProject(t);
  put(stale, 'phases/phase-01-auth/scope.md', '# Phase 01\nmore\n');
  assert.deepEqual(closedState(stale), {
    kind: 'scope-changed',
    facts: { phase: '01', isQuick: false, lockedTests: [], simFiles: [] },
  });

  const config = approvedProject(t);
  put(config, '.phaseproof/config.json', '{"checks":["true"]}');
  assert.equal(closedState(config)?.kind, 'config-changed');
});

const locking = (t: TestContext, approve: boolean) => {
  const root = gitProject(t);
  cli(root, 'init');
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n\n**Locked tests:** tests/a.test.js\n');
  if (approve) {
    put(root, 'tests/a.test.js', 'test\n');
    put(root, '.phaseproof/reviews/phase-01-docs.md', 'VERDICT: PASS\n\n## Findings\n');
    const approved = cli(root, 'approve', '01');
    assert.equal(approved.err, '');
  }
  return root;
};

test('a locked test is writable only until it exists in a commit', (t) => {
  const root = locking(t, false);
  assert.deepEqual(lockOn(root, 'tests/a.test.js'), { state: 'writable' });
  assert.deepEqual(lockOn(root, 'src/a.js'), { state: 'unlocked' });
  assert.equal(kindOf(judgeFile(root, 'claude', 'tests/a.test.js')), 'allow');
  put(root, 'tests/a.test.js', 'x\n');
  commitAll(root);
  assert.deepEqual(lockOn(root, 'tests/a.test.js'), { state: 'unlocked' });
});

test('a locked test yet to be written is no door to the file it is hard linked to', (t) => {
  const root = locking(t, false);
  put(root, 'src/a.js', 'x');
  mkdirSync(join(root, 'tests'));
  linkSync(join(root, 'src/a.js'), join(root, 'tests/a.test.js'));
  assert.equal(kindOf(judgeFile(root, 'claude', 'tests/a.test.js')), 'not-approved');
});

test('an approved locked test is locked, under every name of the file', (t) => {
  const root = locking(t, true);
  assert.deepEqual(lockOn(root, 'tests/a.test.js'), { state: 'locked', phase: '01' });
  symlinkSync(join(root, 'tests/a.test.js'), join(root, 'other.js'));
  assert.equal(kindOf(judgeFile(root, 'claude', 'other.js')), 'locked-test');
  assert.equal(kindOf(judgeFile(root, 'claude', 'src/a.js')), 'allow');
});

test('a signed test that is a link locks the file it leads to', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  put(root, '.phaseproof/approvals/phase-01.json', '{"locked":{"tests/a.test.js":"x"}}');
  put(root, 'src/a.js', 'x');
  mkdirSync(join(root, 'tests'));
  symlinkSync(join(root, 'src/a.js'), join(root, 'tests/a.test.js'));
  assert.deepEqual(lockOn(root, 'src/a.js'), { state: 'locked', phase: '01' });
});

test('a link in the place of a test yet to be written is not writable as one', (t) => {
  const root = locking(t, false);
  mkdirSync(join(root, 'tests'));
  symlinkSync(join(root, 'nowhere.js'), join(root, 'tests/a.test.js'));
  assert.deepEqual(lockOn(root, 'tests/a.test.js'), { state: 'unlocked' });
});

test('a write is judged by what it reaches', (t) => {
  const closed = tempProject(t);
  cli(closed, 'init');
  const cases = [
    ['src/a.js', 'not-approved'],
    ['docs/a.md', 'allow'],
    ['.phaseproof/state.json', 'record-file'],
    ['.phaseproof/config.json', 'allow'],
    ['.phaseproof/reviews/phase-01-docs.md', 'allow'],
    ['.phaseproof/reviews/phase-01-docs.m.md', 'record-file'],
    ['../outside.js', 'allow'],
  ];
  for (const [file, expected] of cases) {
    assert.equal(kindOf(judgeFile(closed, 'claude', file)), expected, file);
  }
  assert.equal(
    kindOf(judgeFile(closed, 'codex', '.phaseproof/reviews/phase-01-docs.md')),
    'record-file',
  );
});

test('a hard link to a document or a state file is not one', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  put(root, 'src/a.js', 'x');
  linkSync(join(root, 'src/a.js'), join(root, 'notes.md'));
  assert.equal(kindOf(judgeFile(root, 'claude', 'notes.md')), 'not-approved');
});

test('a call is judged by its command first, then its path, then each file', (t) => {
  const root = tempProject(t);
  assert.deepEqual(judgeCall({ root, write: ['src/a.js'] }), ALLOW);
  cli(root, 'init');
  assert.deepEqual(judgeCall({ root: null, write: ['src/a.js'] }), ALLOW);
  assert.equal(kindOf(judgeCall({ root, command: 'ls', write: ['src/a.js'] })), 'allow');
  assert.deepEqual(dig(judgeCall({ root, unreadable: true }), 'refusal'), {
    kind: 'unreadable',
    facts: { tool: 'file tool' },
  });
  assert.equal(kindOf(judgeCall({ root, write: ['a.md', 'src/a.js'] })), 'not-approved');
  assert.equal(kindOf(judgeCall({ root })), 'allow');
});
