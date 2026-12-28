import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parsed, PASS, put, tempProject } from './helpers';
import { addUnionMerge, approvePhase, checkResults, gatePhase } from '../src/closing/io';
import { approveOptions } from '../src/closing/options';
import {
  brokenFact,
  gateWarnings,
  noBaseForTests,
  staleScope,
  testLines,
  testsFailed,
} from '../src/closing/gate-words';
import { DEFAULT_CONFIG, resolveRoles } from '../src/phase';
import { describe, listed } from '../src/closing/words';
import { openingNotes, planNotes, roleNotes } from '../src/closing/approval-notes';
import { proofNote } from '../src/closing/proof-note';
import { Refusal, refuse } from '../src/closing/refusal';
import { signedCodeReviewers } from '../src/closing/signed';
import { isRecord, textValue, parseJson } from '../src/kernel';
import { dig } from './guards';

const refused = (run: () => unknown, words: RegExp) =>
  assert.throws(run, (e) => e instanceof Refusal && words.test(e.message));

const fact = (source: string, line: number) => ({ source, line, text: '', patterns: [], id: '' });

test('a refusal carries its words', () => {
  refused(() => refuse('no'), /^no$/);
});

test('a long list is cut, and a failed check shows the end of what it printed', () => {
  assert.equal(listed(['a', 'b', 'c'], 2), 'a, b and 1 more');
  assert.equal(listed([null, 'b']), ', b');
  assert.equal(
    describe([
      { cmd: 'x', code: 0, ms: 3, tail: 'hidden' },
      { cmd: 'y', code: 1, ms: 4, tail: 'one\ntwo' },
    ]),
    '  ok   x (3 ms)\n  FAIL y (4 ms)\n      one\n      two',
  );
});

test('approve takes its two options and only the current phase', () => {
  assert.deepEqual(approveOptions([], '02'), { phase: '02', quick: false, newBase: false });
  assert.deepEqual(approveOptions(['--quick', '2', '--new-base'], '02'), {
    phase: '02',
    quick: true,
    newBase: true,
  });
  refused(
    () => approveOptions(['--fast', '3'], '02'),
    /^unknown option --fast\. Options: --quick, --new-base$/,
  );
  refused(() => approveOptions(['3'], '02'), /^current phase is 02, not 03$/);
});

test('the signed outside code reviewers are handed on as stored, and a list that cannot be read is refused', () => {
  const reviewer = {
    role: 'code-reviewer',
    provider: 'p',
    model: 'm',
    required: false,
    settings: null,
  };
  const { role, ...stored } = reviewer;
  assert.deepEqual(signedCodeReviewers({ outside: [reviewer, { role: 'doc-reviewer' }] }), [
    stored,
  ]);
  assert.deepEqual(signedCodeReviewers({ outside: [{ role, provider: 5, required: 'yes' }] }), [
    { provider: 5, model: undefined, required: 'yes', settings: undefined },
  ]);
  assert.deepEqual(signedCodeReviewers({}), []);
  for (const outside of ['x', true, [null], [5]]) {
    assert.throws(() => signedCodeReviewers({ outside }), /the approval of this phase is damaged/);
  }
});

test('approve says what it opened: quick, removed tests, locks', () => {
  const notes = openingNotes({
    noGit: 'No git.',
    isLost: false,
    quick: true,
    existingDocs: 'VERDICT: FAIL',
    allowance: 'old.test.js',
    locked: ['a'],
    wasLocked: ['a', 'b'],
  });
  assert.deepEqual(notes, [
    'No git.',
    'Approved as quick even though its docs review failed.',
    'The scope allows removing tests: old.test.js.',
    'Locked tests, closed to edits until the gate: a.',
    'No longer locked: b.',
  ]);
  assert.deepEqual(
    openingNotes({
      noGit: null,
      isLost: false,
      quick: true,
      existingDocs: null,
      allowance: '',
      locked: [],
      wasLocked: [],
    }),
    ['Approved as quick: no docs review.'],
  );
});

test('approve says which roles and reviewers were signed', () => {
  const { table } = resolveRoles(undefined);
  const full = roleNotes({ quick: false, table, used: null, described: ['x'], docsOutside: [] });
  assert.equal(full[0], 'Roles signed: all seven at their defaults.');
  assert.match(textValue(full[1]), /^No doc-reviewer start was recorded/);
  assert.equal(full[2], 'Outside reviewers signed: x.');
  assert.match(
    textValue(
      roleNotes({
        quick: false,
        table,
        used: { model: 'opus', effort: 'high' },
        described: [],
        docsOutside: [],
      })[1],
    ),
    /opus\/high, the one being signed/,
  );
  assert.match(
    textValue(
      roleNotes({
        quick: false,
        table,
        used: { model: 'haiku', effort: 'low' },
        described: [],
        docsOutside: [],
      })[1],
    ),
    /^Warning: .*signed as opus\/high\.$/,
  );
  const quick = roleNotes({
    quick: true,
    table,
    used: null,
    described: [],
    docsOutside: [{ role: 'doc-reviewer', provider: 'p', model: 'm', required: true }],
  });
  assert.equal(
    quick[1],
    'Skipped, because this is a quick approval with no docs review: p (required) as outside doc reviewer.',
  );
});

test('approve says what the gate will run, the budget and the docs folders', () => {
  const none = planNotes({ config: DEFAULT_CONFIG, runs: [], budget: null });
  assert.deepEqual(none, [
    'No checks are configured, so the gate cannot pass until .phaseproof/config.json has some.',
  ]);
  const all = planNotes({
    config: { checks: ['a', 'b'], docPaths: ['notes/'] },
    runs: ['c'],
    budget: { lines: 1, files: 2 },
  });
  assert.deepEqual(all, [
    'The gate will run: a ; b.',
    'For this phase it also runs: (1) c.',
    'Budget: 1 line, 2 files of code.',
    'Always writable as docs: notes/.',
  ]);
  assert.equal(
    planNotes({
      config: { checks: [], docPaths: DEFAULT_CONFIG.docPaths },
      runs: ['c'],
      budget: null,
    })[0],
    'No project checks are configured.',
  );
});

test('approve says which docker program proof was signed with', () => {
  const signed = proofNote({
    files: { a: 1, b: 2 },
    docker: { path: '/d', endpoint: null, daemonId: 'abcdefghijklmnop' },
    lines: ['api: x'],
  });
  assert.match(signed, /^Proof required\. Signed 2 files under sim\//);
  assert.match(
    signed,
    /What the overlay does to each service:\napi: x\ndocker: \/d, endpoint unknown, daemon abcdefghijkl\. /,
  );
  assert.match(proofNote({ files: {}, docker: null, lines: [] }), /\nDocker was not found/);
});

test('gate names what made the approval stale, and the broken fact', () => {
  assert.match(staleScope('01', { locked: ['t'], sim: ['s'] }), /^locked test t changed/);
  assert.match(staleScope('01', { locked: [], sim: ['s'] }), /^s under sim\/ changed/);
  assert.match(staleScope('01', { locked: [], sim: [] }), /^phase 01 scope changed/);
  assert.match(brokenFact(['ab'], null), /bound fact \[ab\] is broken/);
  assert.match(
    brokenFact(['ab'], { holds: [], broken: [fact('f.md', 3)], outdated: [], unruled: [] }),
    /bound fact f\.md:3 is broken/,
  );
});

test('gate words the test warnings, capped, and every other warning in order', () => {
  assert.deepEqual(testLines(null, '01'), []);
  assert.match(
    textValue(testLines({ unverifiable: 'a'.repeat(40) }, '01')[0]),
    /commit a{12} is gone/,
  );
  assert.deepEqual(testLines({ unchecked: 'why' }, '01'), ['tests were not compared: why']);
  const many = testLines(
    {
      removed: Array.from({ length: 60 }, (_, i) => `t${i}`),
      skipped: [{ file: 'f', line: 'skip' }],
      incomplete: true,
    },
    '01',
  );
  assert.equal(many.length, 51);
  assert.equal(many.at(-1), 'and 12 more');
  assert.match(noBaseForTests(true), /before the repository had any history/);
  assert.match(noBaseForTests(false), /not a git repository/);
  assert.equal(testsFailed(new Error('boom')), 'tests were not compared: boom');
  const warnings = gateWarnings({
    phase: '01',
    changed: ['s'],
    drift: { warning: 'd', changed: [], fresh: Array.from({ length: 12 }, (_, i) => `f${i}`) },
    outside: ['o'],
    over: '9 lines',
    judged: { holds: [], broken: [], outdated: [fact('a', 1)], unruled: [fact('b', 2)] },
    tests: ['t'],
  });
  assert.equal(warnings.length, 18);
  assert.match(textValue(warnings[0]), /^scenarios changed .*\(s\)/);
  assert.deepEqual(warnings.slice(1, 3), ['d', 'o']);
  assert.equal(warnings[13], 'and 2 more untracked files that appeared after the code review');
  assert.equal(warnings.at(-1), 't');
});

const project = (t: TestContext, checks = ['node -e "process.exit(0)"']) => {
  const root = tempProject(t);
  put(root, '.phaseproof/state.json', '{"phase":"01"}');
  put(root, '.phaseproof/config.json', JSON.stringify({ checks }));
  put(root, 'phases/phase-01-a/scope.md', '# Phase 01\n');
  const said: string[] = [];
  const tools = {
    hostProblems: () => [],
    signProof: () => ({ files: {}, docker: null, lines: [] }),
    out: (text: string) => said.push(text),
  };
  return { root, said, tools, at: { root, current: '01' } };
};

test('the records phaseproof writes are merged and ignored as they should be', (t) => {
  const { root } = project(t);
  addUnionMerge(root);
  addUnionMerge(root);
  assert.equal(
    readFileSync(join(root, '.phaseproof/.gitattributes'), 'utf8'),
    'runs/reviews.jsonl merge=union\nruns/roles-applied.jsonl -text\n',
  );
  assert.equal(readFileSync(join(root, '.phaseproof/.gitignore'), 'utf8'), 'cache/\nproof/\n');
});

test('checks are run and recorded, and none configured is refused', (t) => {
  const { root } = project(t);
  assert.equal(checkResults(root, '01')[0]?.code, 0);
  assert.equal(
    dig(
      parseJson(readFileSync(join(root, '.phaseproof/runs/phase-01-checks.json'), 'utf8')),
      'phase',
    ),
    '01',
  );
  put(root, '.phaseproof/config.json', '{"checks":[]}');
  refused(() => checkResults(root, '01'), /^no checks configured/);
});

test('approve writes the approval with its keys in order, then gate closes the phase', (t) => {
  const { root, said, tools, at } = project(t);
  refused(() => gatePhase(at, [], tools), /never approved/);
  refused(
    () => approvePhase(at, [], tools),
    /^docs review for phase 01: no review report \(\.phaseproof\/reviews\/phase-01-docs\.md\)$/,
  );
  assert.equal(existsSync(join(root, '.phaseproof/approvals')), false);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  put(root, '.phaseproof/blocks/phase-01.json', '{}');
  approvePhase(at, [], tools);
  assert.match(
    textValue(said[0]),
    /^phase 01 approved\. Code is open for this phase\. Block cleared\. /,
  );
  const approval = parsed(
    readFileSync(join(root, '.phaseproof/approvals/phase-01.json'), 'utf8'),
    isRecord,
  );
  assert.deepEqual(Object.keys(approval), [
    'phase',
    'approvedAt',
    'head',
    'base',
    'size',
    'scopeHash',
    'docsReview',
    'configHash',
    'locked',
  ]);
  refused(() => gatePhase(at, [], tools), /^code review for phase 01/);
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  put(
    root,
    '.phaseproof/approvals/phase-01.json',
    JSON.stringify({ ...approval, hosts: ['codex'] }),
  );
  refused(() => gatePhase(at, [], tools), /^phase was approved with codex installed/);
  put(root, '.phaseproof/approvals/phase-01.json', JSON.stringify(approval));
  gatePhase(at, [], tools);
  assert.equal(said.at(-1), 'phase 01 gate: PASS');
  assert.equal(existsSync(join(root, '.phaseproof/gates/phase-01.json')), true);
});

test('a failed check leaves the gate open, and a changed scope or a host out of place refuses it first', (t) => {
  const { root, tools, at } = project(t, ['node -e "process.exit(1)"']);
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  approvePhase(at, ['--quick'], tools);
  refused(() => gatePhase(at, [], tools), /^checks failing, gate stays open$/);
  assert.equal(existsSync(join(root, '.phaseproof/gates')), false);
  put(root, 'phases/phase-01-a/scope.md', '# Phase 01\nmore\n');
  refused(() => gatePhase(at, [], tools), /scope changed since approval/);
  refused(() => gatePhase(at, [], { ...tools, hostProblems: () => ['host gone'] }), /^host gone$/);
  rmSync(join(root, 'phases'), { recursive: true });
  refused(() => approvePhase(at, [], tools), /^write phases\/phase-01-<name>\/scope\.md first$/);
});
