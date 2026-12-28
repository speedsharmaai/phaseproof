// Verdicts, bound facts, the history of reviews, the first review and the report, part by part.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, symlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { about, clip, covering, describe, factsIn } from '../src/reviews/facts';
import { fetchedEntry, notFetched, stale } from '../src/reviews/first';
import { globMatches } from '../src/reviews/glob';
import { entriesIn } from '../src/reviews/history';
import {
  confirmFacts,
  describeFact,
  factsCovering,
  factsFor,
  judgeFacts,
  loadFacts,
} from '../src/reviews/io/facts';
import { firstReview, firstReviewer, strictFirst } from '../src/reviews/io/first';
import { historyFile, readHistory, recordHistory } from '../src/reviews/io/history';
import { report } from '../src/reviews/io/report';
import { boundNote, forgetSeen, pruneSeen } from '../src/reviews/io/seen';
import { reportText } from '../src/reviews/report';
import { brokenRulings, judge, rulings } from '../src/reviews/rulings';
import { parseVerdict } from '../src/reviews/verdict';
import { put, tempProject } from './helpers';
import { textValue } from '../src/kernel';
import type { Entry } from '../src/reviews/history';
import { dig, first, must, without } from './guards';

const fact = (patterns: string[], id = 'aaaaaaaaaa') => ({
  source: 'docs/learnings.md',
  line: 1,
  text: 't',
  patterns,
  id,
});
const LEARNINGS = '- cents, not rupees (applies to: src/pay/, `./src/a.ts`, none)\n';

test('a verdict is a pass only with nothing against it', () => {
  assert.equal(parseVerdict('VERDICT: PASS').pass, true);
  assert.equal(parseVerdict('**VERDICT:** PASS\nVERDICT: PASS | FAIL').pass, true);
  assert.equal(parseVerdict('VERDICT: PASS\nVERDICT: FAILED').reason, 'verdict is FAIL');
  assert.equal(parseVerdict('VERDICT: PASS\n- [blocker] x').reason, 'PASS with 1 open blocker(s)');
  assert.deepEqual(parseVerdict('1) [Blocker] y'), {
    pass: false,
    reason: 'no VERDICT line',
    blockers: ['1) [Blocker] y'],
  });
  assert.equal(parseVerdict(undefined).reason, 'no review report');
  assert.equal(
    parseVerdict('VERDICT: PASS | FAIL').reason,
    'no VERDICT line',
    'the line that shows both',
  );
});

test('a pattern names a file, a folder, or files by stars', () => {
  const yes: [string, string][] = [
    ['a/b.ts', 'A/B.ts'],
    ['a/', 'a/b/c'],
    ['a/*.ts', 'a/b.ts'],
    ['a/**/c', 'a/c'],
    ['a/**/c', 'a/x/y/c'],
    ['**', 'a/b'],
    ['a*b*c', 'abbc'],
    ['**/x', 'x'],
    ['a/b*', 'a/b'],
  ];
  const no: [string, string][] = [
    ['a/b.ts', 'a/b.tsx'],
    ['a/*.ts', 'a/b/c.ts'],
    ['ab*ba', 'aba'],
    ['a*x*c', 'abc'],
    ['a/**/c', 'a/c/d'],
    ['a/*', 'a'],
    ['a', 'a/b'],
  ];
  for (const [pattern, path] of yes)
    assert.equal(globMatches(pattern, path), true, `${pattern} ${path}`);
  for (const [pattern, path] of no)
    assert.equal(globMatches(pattern, path), false, `${pattern} ${path}`);
  assert.equal(globMatches(`${'**/'.repeat(2000)}x`, `${'a/'.repeat(2000)}y`), false);
});

test('facts are read from list items and from decisions', () => {
  const [one, ...rest] = factsIn(
    'docs/learnings.md',
    `intro\r\n${LEARNINGS}no bullet (applies to: a)\n- nothing (applies to: none)`,
  );
  assert.deepEqual(
    [one?.line, one?.text, one?.patterns, rest.length],
    [2, 'cents, not rupees', ['src/pay/', 'src/a.ts'], 0],
  );
  assert.match(textValue(one?.id), /^[0-9a-f]{10}$/);
  const [twice] = factsIn('docs/learnings.md', '- a (applies to: x) (applies to: y)');
  assert.deepEqual([twice?.text, twice?.patterns], ['a (applies to: x)', ['y']]);
  const [decision] = factsIn(
    'docs/decisions/1.md',
    '# Use cents\n\n**Applies to:** src/pay/\nwhy\n',
  );
  assert.equal(decision?.text, 'decision: Use cents. Read it before changing this file');
  assert.equal(decision?.line, 3);
  assert.notEqual(
    first(factsIn('docs/decisions/1.md', '# Use cents\n\n**Applies to:** src/pay/\nother\n')).id,
    decision.id,
    'the body is part of the id',
  );
  assert.deepEqual(factsIn('docs/decisions/2.md', '# No line'), []);
});

test('the closest fact comes first, and long text is cut', () => {
  const [wide, near] = [fact(['src/**'], 'w'), fact(['src/pay/*'], 'n')];
  assert.deepEqual(
    about([wide, near, fact(['lib/'])], 'src/pay/a').map((each) => each.id),
    ['n', 'w'],
  );
  assert.deepEqual(covering([wide, near], ['x', 'src/b']), [wide]);
  assert.equal(clip('abcdef', 5), 'ab...');
  assert.equal(describe(wide, 'why'), '- [w] docs/learnings.md:1 t (why)');
});

test('a ruling counts only under Facts, and the worst one wins', () => {
  const review = [
    '- [0000000001] broken',
    '## Facts',
    '- [0000000002] holds',
    '- [0000000002] outdated',
    '- [0000000002] holds',
    '- [0000000003] src/a.ts:1 - holds',
    '- [0000000004] holds | broken',
    '- [0000000005] x (not checked by a gate yet)',
    '- [0000000006] I say it is broken',
    '### inside',
    '- [0000000007] holds',
    '## Next',
    '- [0000000008] broken',
  ].join('\n');
  assert.deepEqual(
    [...rulings(review)],
    [
      ['0000000002', 'outdated'],
      ['0000000003', 'holds'],
      ['0000000006', 'broken'],
      ['0000000007', 'holds'],
    ],
  );
  assert.deepEqual(brokenRulings(review), ['0000000006']);
  assert.deepEqual(
    [...rulings('Facts:\n- [0000000009] holds\n# H\n- [000000000a] holds')],
    [['0000000009', 'holds']],
  );
  assert.equal(rulings(null).size, 0);
});

test('a fact ruled broken counts even where the change is not bound to it', () => {
  const [bound, far] = [fact(['a'], '0000000001'), fact(['b'], '0000000002')];
  const judged = judge([bound, far], [bound], 'Facts\n- [0000000002] broken');
  assert.deepEqual(
    [judged.broken, judged.unruled, judged.holds, judged.outdated],
    [[far], [bound], [], []],
  );
});

test('a damaged history line is skipped, and blockers are a count', () => {
  const line = { phase: '01', kind: 'code', verdict: 'FAIL', blockers: -1, model: 'm' };
  const text = [
    'x',
    '[]',
    JSON.stringify({ ...line, kind: 'no' }),
    JSON.stringify({ ...line, verdict: 'no' }),
    JSON.stringify({ ...line, phase: 1 }),
    JSON.stringify(line),
    JSON.stringify({ ...line, blockers: 2 }),
  ].join('\n');
  assert.deepEqual(entriesIn(text), [
    { ...line, blockers: 0 },
    { ...line, blockers: 2 },
  ]);
});

test('the report adds up the phases and their reviews', () => {
  const entry = (
    verdict: Entry['verdict'],
    blockers: number,
    kind: Entry['kind'] = 'code',
  ): Entry => ({ phase: '01', kind, verdict, blockers });
  const phases = [
    { phase: '01', name: 'n'.repeat(30), status: 'gate passed', gateWarnings: 1 },
    { phase: '02', name: '', status: 'planning', gateWarnings: null },
  ];
  const text = reportText(phases, [
    entry('FAIL', 2),
    entry('PASS', 0),
    entry('PASS', 0, 'docs'),
  ]).split('\n');
  assert.equal(
    text[3],
    `01     ${'n'.repeat(24)}  gate passed  2 reviews, 1 failed, 2 blocker findings; 1 gate warning`,
  );
  assert.equal(text[4], `02     ${'-'.padEnd(25)} planning     -`);
  assert.equal(
    text[6],
    '1 phase closed. 3 reviews recorded (docs, design and code), 1 failed, 2 blocker findings across them, 1 gate warning.',
  );
  assert.match(textValue(text[7]), /^1 review failed before a gate/);
  assert.match(reportText([], []), /Review history is recorded from phaseproof 0\.7/);
  assert.match(reportText([], [entry('PASS', 0)]), /across them, 0 gate warnings\.$/);
});

test('the record of the first review is found by its text', () => {
  const entry = (more: object) => ({
    type: 'review',
    slot: 'first',
    phase: '01',
    kind: 'code',
    review: 'h',
    ...more,
  });
  const asked = { phase: '01', kind: 'code', review: 'h' };
  assert.equal(
    fetchedEntry(
      [
        entry({ n: 1 }),
        entry({ n: 2 }),
        entry({ slot: 'x' }),
        entry({ review: 'i' }),
        entry({ kind: 'docs' }),
        entry({ phase: '02' }),
        entry({ type: 'x' }),
      ],
      asked,
    )?.['n'],
    2,
  );
  assert.match(stale('docs'), /^the docs changed/);
  assert.match(stale('code'), /^code changed/);
  assert.match(notFetched('code', false), /no session saved it/);
  assert.doesNotMatch(notFetched('code', true), /no session saved it/);
});

test('facts of a project: loaded, described and confirmed at a gate', (t) => {
  const root = tempProject(t);
  put(root, 'docs/learnings.md', LEARNINGS);
  put(root, 'docs/decisions/b.md', '# B\n**Applies to:** lib/\n');
  put(root, 'docs/decisions/a.MD', '# A\n**Applies to:** lib/\n');
  put(root, 'docs/decisions/big.md', `**Applies to:** lib/\n${'x'.repeat(262_144)}`);
  const facts = loadFacts(root);
  assert.deepEqual(
    facts.map((each) => each.source),
    ['docs/learnings.md', 'docs/decisions/a.MD', 'docs/decisions/b.md'],
  );
  assert.equal(factsFor(root, 'src/a.ts').length, 1);
  assert.equal(factsCovering(root, ['lib/x']).length, 2);
  assert.match(describeFact(root, must(facts[0])), /\(not checked by a gate yet\)$/);
  assert.equal(confirmFacts(root, '03', []), 0);
  assert.equal(existsSync(join(root, '.phaseproof/runs/facts.json')), false);
  assert.equal(confirmFacts(root, '03', [must(facts[0])]), 1);
  assert.match(describeFact(root, must(facts[0])), /\(checked at the phase 03 gate\)$/);
  assert.equal(judgeFacts(root, ['src/a.ts'], `Facts\n- [${facts[0]?.id}] holds`).holds.length, 1);
  assert.equal(confirmFacts(root, '04', [must(facts[1])]), 1);
  assert.match(
    describeFact(root, must(facts[0])),
    /\(checked at the phase 03 gate\)$/,
    'an earlier gate is kept',
  );
  assert.match(describeFact(root, must(facts[1])), /\(checked at the phase 04 gate\)$/);
  for (const damaged of ['[1]', '"x"', '5', 'null', '{']) {
    put(root, '.phaseproof/runs/facts.json', damaged);
    assert.equal(confirmFacts(root, '05', [must(facts[0])]), 1);
    assert.match(describeFact(root, must(facts[0])), /\(checked at the phase 05 gate\)$/, damaged);
  }
});

const edit = (path: string, session = 's/1') => ({
  tool_name: 'Edit',
  tool_input: { file_path: path },
  session_id: session,
});

test('a session is shown each fact once, three at a time', (t) => {
  const root = tempProject(t);
  put(
    root,
    'docs/learnings.md',
    Array.from({ length: 4 }, (_, i) => `- fact ${i} (applies to: a.ts)`).join('\n'),
  );
  assert.match(textValue(boundNote(root, edit('a.ts'))), /\nand 1 more: phaseproof facts a\.ts$/);
  assert.equal(existsSync(join(root, '.phaseproof/cache/seen-s_1.json')), true);
  assert.match(readFileSync(join(root, '.phaseproof/.gitignore'), 'utf8'), /cache\//);
  assert.match(textValue(boundNote(root, edit('a.ts'))), /fact 3/);
  assert.equal(boundNote(root, edit('a.ts')), null);
  forgetSeen(root, 's/1');
  assert.match(textValue(boundNote(root, edit('a.ts'))), /fact 0/);
  for (const input of [
    null,
    { ...edit('a.ts'), tool_name: 'Read' },
    edit('b.ts'),
    edit('../out'),
    { tool_name: 'Write' },
  ])
    assert.equal(boundNote(root, input), null);
});

test('a linked seen file is not written through', (t) => {
  const root = tempProject(t);
  put(root, 'docs/learnings.md', '- f (applies to: a.ts)');
  put(root, 'target.json', '[]');
  mkdirSync(join(root, '.phaseproof/cache'), { recursive: true });
  symlinkSync(join(root, 'target.json'), join(root, '.phaseproof/cache/seen-s.json'));
  assert.match(textValue(boundNote(root, edit('a.ts', 's'))), /facts bound to a\.ts/);
  assert.equal(readFileSync(join(root, 'target.json'), 'utf8'), '[]');
});

test('old notes of what was seen are removed after a week', (t) => {
  const root = tempProject(t);
  const now = Date.now();
  const aged = (name: string, days: number) => {
    const file = put(root, `.phaseproof/cache/${name}`, '[]');
    const then = new Date(now - days * 86_400_000);
    utimesSync(file, then, then);
    return file;
  };
  const [old, young, other] = [
    aged('seen-a.json', 8),
    aged('seen-b.json', 6),
    aged('other.json', 30),
  ];
  pruneSeen(root, now);
  assert.deepEqual(
    [old, young, other].map((file) => existsSync(file)),
    [false, true, true],
  );
  pruneSeen(join(root, 'nowhere'));
});

const active = (t: TestContext) => {
  const root = tempProject(t);
  put(root, '.phaseproof/state.json', '{"phase":"02"}');
  return root;
};

test('a saved review is noted once', (t) => {
  const root = active(t);
  const path = '.phaseproof/reviews/phase-01-code.md';
  put(root, path, 'VERDICT: FAIL\n- [blocker] x\n');
  assert.equal(recordHistory(root, path), true);
  assert.equal(recordHistory(root, join(root, path)), false);
  put(
    root,
    historyFile(root).slice(root.length + 1),
    readFileSync(historyFile(root), 'utf8').trimEnd(),
  );
  put(root, path, 'VERDICT: PASS\n');
  assert.equal(recordHistory(root, path), true);
  assert.deepEqual(
    readHistory(root).map((e) => [e.verdict, e.blockers]),
    [
      ['FAIL', 1],
      ['PASS', 0],
    ],
  );
  for (const other of [
    undefined,
    'a.md',
    '.phaseproof/reviews/phase-1-code.md',
    '.phaseproof/reviews/phase-03-docs.md',
  ])
    assert.equal(recordHistory(root, other), false);
});

test('the report of a project', (t) => {
  const root = active(t);
  put(root, 'phases/phase-01-first/scope.md');
  put(root, 'phases/phase-02/scope.md');
  put(root, 'phases/phase-03-x/scope.md');
  put(root, 'phases/phase-04-file');
  put(root, '.phaseproof/gates/phase-01.json', '{"testWarnings":["a"]}');
  put(root, '.phaseproof/blocks/phase-03.json', '{}');
  put(
    root,
    '.phaseproof/runs/reviews.jsonl',
    JSON.stringify({ phase: '10', kind: 'code', verdict: 'PASS' }),
  );
  const rows = report(root)
    .split('\n')
    .slice(3, 7)
    .map((row) => row.replace(/\s+/g, ' '));
  assert.deepEqual(rows, [
    '01 first gate passed -; 1 gate warning',
    '02 - planning -',
    '03 x blocked -',
    '10 - not started 1 review, 0 failed, 0 blocker findings',
  ]);
});

test('the first review is the one the script or a session recorded', (t) => {
  const root = active(t);
  put(root, 'phases/phase-02/scope.md', 's');
  assert.equal(firstReviewer(root, 'code'), null);
  assert.equal(strictFirst(root, 'code'), false);
  const asked = { phase: '02', kind: 'docs' };
  const before = firstReview(root, asked, { text: 'x', approval: null });
  assert.match(textValue(dig(before, 'why')), /no session saved it/);
  put(
    root,
    '.phaseproof/config.json',
    JSON.stringify({ roles: { 'doc-reviewer': { provider: 'codex', model: 'm' } } }),
  );
  const chosen = must(firstReviewer(root, 'docs'));
  const named = without(chosen, 'settings');
  assert.match(textValue(dig(chosen, 'settings')), /^[0-9a-f]{64}$/);
  assert.deepEqual(named, {
    role: 'doc-reviewer',
    provider: 'codex',
    model: 'm',
    required: true,
    first: true,
  });
  assert.equal(strictFirst(root, 'docs'), true);
  const after = firstReview(root, asked, { text: 'x', approval: null });
  assert.doesNotMatch(textValue(dig(after, 'why')), /session/);
  put(
    root,
    '.phaseproof/config.json',
    JSON.stringify({ roles: { 'code-reviewer': { provider: 'codex', model: 'm' } } }),
  );
  put(
    root,
    '.phaseproof/runs/phase-02-code-review.json',
    JSON.stringify({ review: createHash('sha256').update('x').digest('hex') }),
  );
  assert.equal(
    firstReview(root, { phase: '02', kind: 'code' }, { text: 'x', approval: null }).ok,
    false,
    "a session's record does not stand in for the named provider",
  );
  put(root, '.phaseproof/config.json', '{}');
  assert.deepEqual(
    firstReview(root, { phase: '02', kind: 'code' }, { text: 'x', approval: null }),
    { ok: true, via: 'session' },
  );
  put(root, '.phaseproof/approvals/hosts.json', '{"hosts":{"codex":{}}}');
  assert.equal(firstReviewer(root, 'code')?.provider, 'claude');
});
