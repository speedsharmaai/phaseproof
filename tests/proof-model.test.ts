import { test } from 'node:test';
import assert from 'node:assert/strict';
import { put, tempProject } from './helpers';
import { AS_IS } from '../src/proof/hide';
import { caseOf, namesListed } from '../src/proof/cases';
import { chooseModel } from '../src/proof/choose';
import { evidenceOf, listAssets } from '../src/proof/evidence';
import { expected, happened, shown } from '../src/proof/words';
import { hideWith, redactionNotes } from '../src/proof/redact';
import { loadRuns } from '../src/proof/io/runs';
import { stepsOf } from '../src/proof/steps';
import { storedFingerprint } from '../src/proof/stored';
import { textValue } from '../src/kernel';
import type { Gathered, CaseRead, ThreeRuns } from '../src/proof/gathered';
import type { Search } from '../src/proof/redact';
import type { EvidenceKind, RunRecord } from '../src/sim/scenarios/run-record';
import { reportCase, runRecord } from './records';

const marked = (value: unknown) => `<${String(value)}>`;
const marking = { text: marked, whole: marked, deep: (value: unknown) => value };

test('a wait is worded with what it waits for, however the file nests them, up to a limit', () => {
  const wait = (poll: object, within = 2) => ({ kind: 'wait', within, poll });
  assert.equal(
    expected(wait({ kind: 'called', api: 'pay', method: 'GET', path: '/{{ id }}', count: 1 })),
    'Within 2 seconds: pay receives GET /(the id kept earlier) exactly 1 time.',
  );
  assert.equal(
    expected(wait(wait({ kind: 'run' }, 1))),
    'Within 2 seconds: Within 1 second: the command ends with code 0.',
  );
  assert.equal(expected({ kind: 'wait', within: 2 }), 'Within 2 seconds: It works.');
  assert.equal(expected({ kind: 'fault', service: 'db', action: 'melt' }), 'db melt.');
  const deep = Array.from({ length: 5000 }).reduce<object>((poll) => wait(poll), { kind: 'run' });
  assert.throws(() => expected(deep), RangeError);
  const nested = Array.from({ length: 5000 }).reduce<object>((poll) => ({ poll }), {});
  assert.throws(() => shown(nested, AS_IS), RangeError);
});

test('a value that has to be text is not turned into one', () => {
  assert.throws(() => expected({ kind: 'called', path: 5 }), TypeError);
  assert.throws(() => expected({ kind: 'fault', service: ['a'], action: 'stop' }), TypeError);
  assert.throws(() => expected(null), TypeError);
  assert.throws(() => happened(null, {}), TypeError);
  assert.equal(happened({ kind: 'wait', poll: { kind: 'fault' } }, { seen: 1 }), 'Done.');
  const same = (s: string) => s;
  const redactor = { text: same, whole: same, deep: (v: unknown) => v, count: 0 };
  assert.throws(() => hideWith(redactor).text(5), TypeError);
  assert.throws(() => hideWith(redactor).whole(undefined), TypeError);
});

const result = (ok: boolean, label = 'step-1') => ({
  label,
  kind: 'run',
  says: 'Run.',
  ok,
  ms: 4,
  ...(ok ? {} : { why: 'exit' }),
});
type Read = {
  readonly ok?: boolean;
  readonly def?: object;
  readonly detail?: object;
  readonly status?: string;
  readonly steps?: ReturnType<typeof result>[];
};
const read = ({
  ok = true,
  def = {
    steps: [
      { kind: 'run', says: 'Run.' },
      { kind: 'run', says: 'Again.' },
    ],
  },
  detail = { seen: { exit: 0 } },
  status = 'unchanged',
  steps = [result(ok)],
}: Read = {}): CaseRead => ({
  result: { name: 'n', ok, steps, file: 'n.json', def: '' },
  def,
  isAsRun: true,
  compared: { status, changed: [], screens: [] },
  details: new Map([['step-1', detail]]),
});

test('the steps are the ones written and then what ran besides, each with what it saw', () => {
  const steps = stepsOf(read({ steps: [result(true), result(true, 'extra')] }), AS_IS);
  assert.deepEqual(
    steps.map((s) => [s.label, s.state, s.happened]),
    [
      ['step-1', 'ok', 'It ended with code 0.'],
      ['step-2', 'not run', 'Not run, because an earlier step failed.'],
      [
        'extra',
        'ok',
        'What this step saw is no longer on disk as the run recorded it, so it is not shown.',
      ],
    ],
  );
  assert.equal(
    stepsOf(read({ ok: false, detail: { detail: 'boom' } }), marking)[0]?.happened,
    'It failed: <boom>',
  );
  assert.equal(stepsOf(read({ ok: false, detail: {} }), marking)[0]?.happened, 'It failed: exit');
});

const run = { record: runRecord({ evidence: [] }), dir: 'd' };
const context = (listed: unknown) => {
  const runs: ThreeRuns = [run, run, run];
  return { runs, listed, hide: AS_IS };
};

test('a case is judged by what ran, what changed and what was listed to change', () => {
  const of = (change: Read, listed: unknown = []) => caseOf(read(change), context(listed));
  assert.deepEqual([of({}).status, of({}).reason, of({}).ms], ['passed', null, 4]);
  assert.equal(of({ ok: false }).status, 'failed');
  assert.equal(of({ status: 'noisy' }).status, 'noisy');
  assert.equal(of({ status: 'changed' }).status, 'unexpected');
  assert.equal(of({ status: 'changed' }, ['n']).status, 'passed');
  assert.equal(
    of({ status: 'unchanged' }, 'banana').status,
    'unexpected',
    'a text answers includes, as before',
  );
  assert.throws(() => of({}, 5), TypeError);
  assert.deepEqual(namesListed('ab'), ['a', 'b']);
});

const shot = (sha: string, kind = 'screenshot') => ({
  scenario: 'n',
  kind,
  step: 1,
  name: 's',
  file: 'a.png',
  sha256: sha.repeat(64),
});

test('each evidence file is listed once, in the order the page first needs it', () => {
  const at = (evidence: readonly EvidenceKind[]) => ({
    record: runRecord({ evidence }),
    dir: 'd',
  });
  const runs: ThreeRuns = [
    at([shot('a')]),
    at([]),
    at([
      shot('a'),
      shot('b', 'diff'),
      { ...shot('c', 'video'), file: 'v.webm' },
      { ...shot('d', 'trace'), file: 't.zip' },
    ]),
  ];
  const found = evidenceOf([{ step: 1, name: 's', status: 'changed' }], {
    runs,
    name: 'n',
    hide: AS_IS,
  });
  const listed = listAssets([reportCase(found)]);
  assert.deepEqual(
    listed.assets.map((a) => [a.sha256[0], a.ext]),
    [
      ['a', 'png'],
      ['b', 'png'],
      ['c', 'webm'],
    ],
  );
  assert.deepEqual(listed.cases[0]?.shots, [
    { name: 's', status: 'changed', before: 0, after: 0, diff: 1 },
  ]);
  assert.equal(listed.cases[0]?.videos[0]?.asset, 2);
  assert.deepEqual(found.traces, ['.phaseproof/cache/sim/r/evidence/t.zip']);
  assert.throws(() => evidenceOf('shots', { runs, name: 'n', hide: AS_IS }), TypeError);
});

const stored = (change: Partial<RunRecord> = {}) => ({ record: runRecord(change), dir: 'd' });
const gathered = (record: object = {}, change: Partial<RunRecord> = {}): Gathered => ({
  phase: '01',
  record,
  runs: [stored(), stored(), stored(change)],
  cases: [],
  manifest: {},
  notes: ['n'],
  scope: '# Phase 01 - Demo',
  folder: null,
  checks: { run: null, note: null },
  stack: [],
});

test('the verdict and the problems are taken from the record, with only the names in them hidden', () => {
  const model = (record?: object, change?: Partial<RunRecord>) =>
    chooseModel(gathered(record, change), AS_IS).model;
  assert.deepEqual(
    [model().verdict, model().sealed, model().name, model().commit],
    ['PASSED', true, 'Demo', ''],
  );
  assert.equal(model({ notRun: ['x'] }).verdict, 'INCOMPLETE');
  assert.equal(model({ problems: ['p'] }).verdict, 'FAILED');
  assert.equal(model({}, { counts: false }).verdict, 'FAILED');
  for (const record of [{ problems: 'p' }, { notRun: 'x' }, { listed: 5 }])
    assert.throws(() => model(record), TypeError, JSON.stringify(record));
  const hide = {
    text: (v: unknown) => (v === 'long name' ? '[2]' : v === 'long' ? '[1]' : v),
    whole: (v: unknown) => v,
    deep: (v: unknown) => v,
  };
  assert.deepEqual(
    chooseModel(
      gathered({ listed: ['long', 'long name'], problems: ['long name failed, long too'] }),
      hide,
    ).model.problems,
    ['[2] failed, [1] too'],
  );
});

test('a stored fingerprint keeps its paths, and a side that is missing is refused', () => {
  assert.deepEqual(storedFingerprint({ tracked: { a: 'h', b: 5 }, untracked: {} }), {
    tracked: { a: 'h', b: '' },
    untracked: {},
  });
  assert.throws(() => storedFingerprint({}), TypeError);
});

test('what could not be searched for secrets is said once for each kind', () => {
  const none = {
    unread: [],
    skipped: [],
    unsearched: 0,
    unclear: [],
    crowded: [],
    dropped: 0,
    short: 0,
  };
  const notes = (found: Partial<Search>) =>
    redactionNotes({ ...none, ...found }, { maxEnvFiles: 7, hide: (s: string) => s });
  assert.deepEqual(notes({}), []);
  const all = notes({
    unread: Array.from({ length: 12 }, (_, i) => `e${i}`),
    skipped: ['s'],
    unsearched: 2,
    unclear: [{ file: '.env', names: ['A'] }],
    crowded: ['c', 'd'],
    dropped: 1,
    short: 2,
  });
  assert.equal(all.length, 7);
  assert.match(
    textValue(all[0]),
    /^12 env files could not be read \(e0, .*e9 and 2 more\), so values/,
  );
  assert.match(textValue(all[2]), /^1 env file skipped, over the limit of 7 \(s\)/);
  assert.match(textValue(all[3]), /^2 env files have a line with more than/);
  assert.match(textValue(all[6]), /^2 entries under "redact" in sim\.json are shorter/);
  assert.match(textValue(notes({ short: 1 })[0]), /^1 entry .* is shorter .* and is not used/);
});

test('the run records are read only when all three are named and hold what a report needs', (t) => {
  const root = tempProject(t);
  const record = { seal: {}, scenarios: [], fingerprint: {}, sim: {} };
  put(root, '.phaseproof/runs/sim/a.json', JSON.stringify(record));
  put(root, '.phaseproof/runs/sim/bad.json', JSON.stringify({ ...record, scenarios: 'x' }));
  assert.equal(loadRuns(root, { runs: ['a', 'a', 'a'] }).length, 3);
  for (const runs of [undefined, 'aaa', ['a', 'a'], ['a', 'a', 5], ['a', 'a', '../a']])
    assert.throws(() => loadRuns(root, { runs }), /the record of the last run is damaged/);
  assert.throws(
    () => loadRuns(root, { runs: ['a', 'bad', 'a'] }),
    /the record of run bad is missing or damaged/,
  );
  assert.throws(() => loadRuns(root, null), /the record of the last run is damaged/);
});

test('a text and a whole value each go through their own redaction', () => {
  const hide = hideWith({
    text: (s) => `text(${s})`,
    whole: (s) => `whole(${s})`,
    deep: (v) => [v],
    count: 0,
  });
  assert.deepEqual(
    [hide.text('a'), hide.whole('b'), hide.deep('c')],
    ['text(a)', 'whole(b)', ['c']],
  );
});
