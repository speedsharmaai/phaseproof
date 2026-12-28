// The options, the record and the verdicts of `sim run` and `sim compare`, one function at a time.
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRunArgs, SimRefusal, summary, compareScreens, describe, judge } from '../src/sim';
import {
  whyNotProof,
  type Doubts,
  type RunRecord,
  type ScenarioEnd,
} from '../src/sim/scenarios/run-record';
import { verdictOf, failedIn, type Judged, type Verdict } from '../src/sim/compare/verdict';
import { textValue } from '../src/kernel';
import type { Captures, Run } from '../src/sim/compare/captures';
import type { Screen, ScreenStatus } from '../src/sim/compare/screens';

test('the options of a run are read in any order, and unsafe mixes are refused', () => {
  assert.deepEqual(parseRunArgs([]), { ref: 'head', images: {}, names: [] });
  assert.deepEqual(parseRunArgs(['one', '--ref', 'base', '--before-image', 'app=img:1', 'two']), {
    ref: 'base',
    images: { app: 'img:1' },
    names: ['one', 'two'],
  });
  assert.equal(parseRunArgs(['--online']).online, true);
  for (const bad of [
    ['--ref'],
    ['--ref', 'main'],
    ['--wrong'],
    ['--before-image', 'app'],
    ['--before-image', 'app=-x'],
    ['--before-image', 'app=i'],
    ['--online', '--ref', 'base'],
    ['--ref', 'base', '--before-image', 'a=1', '--before-image', 'a=2'],
  ]) {
    assert.throws(() => parseRunArgs(bad), SimRefusal, bad.join(' '));
  }
});

const DOUBTS: Doubts = {
  before: { code: 'c', sim: 's' },
  after: { code: 'c', sim: 's' },
  browserMode: null,
  isOnline: false,
  isSealed: true,
  isSimChanged: false,
  isUnsigned: false,
  isApproved: true,
};

test('a run counts only when nothing speaks against it', () => {
  assert.deepEqual([...whyNotProof(DOUBTS)], []);
  const one = (change: Partial<Doubts>) => whyNotProof({ ...DOUBTS, ...change });
  assert.match(textValue(one({ after: { code: null, sim: 's' } })[0]), /could not list/);
  assert.match(textValue(one({ after: { code: 'd', sim: 's' } })[0]), /code changed/);
  assert.match(textValue(one({ browserMode: 'host' })[0]), /browser not sealed/);
  assert.deepEqual(
    [...one({ isOnline: true, isSealed: false })],
    ['this run had the network on: it is not sealed, so it is never proof'],
  );
  assert.match(textValue(one({ isSealed: false })[0]), /not sealed when the run ended/);
  assert.match(textValue(one({ isSimChanged: true })[0]), /sim\/ changed/);
  assert.match(textValue(one({ isUnsigned: true })[0]), /not signed/);
  assert.match(textValue(one({ isApproved: false })[0]), /not approved/);
});

const scenarioEnd = (name: string, ok: boolean, steps: ScenarioEnd['steps']): ScenarioEnd => ({
  name,
  ok,
  steps,
  file: `${name}.json`,
  def: '',
});

const record = (more: Partial<RunRecord>): RunRecord => ({
  at: '',
  phase: '01',
  role: 'after',
  run: 'r1',
  ref: 'head',
  commit: null,
  base: null,
  project: 'p',
  note: undefined,
  fingerprint: { before: null, after: null },
  sim: { before: '', after: '', signed: true },
  used: {},
  counts: true,
  why: [],
  images: {},
  seal: { start: { sealed: true, probe: null }, end: { sealed: true, reasons: [] } },
  scenarios: [scenarioEnd('a', true, [{ ok: true }])],
  ...more,
});

const said = (more: Partial<RunRecord>) => {
  const lines: string[] = [];
  const holds = summary(record(more), (line) => lines.push(line));
  return { holds, text: lines.join('\n') };
};

test('the summary says what ran, whether it was sealed and whether it can count', () => {
  const good = said({});
  assert.equal(good.holds, true);
  assert.match(
    good.text,
    /1 scenario, 1 steps, all ok\nseal: sealed at the start, sealed at the end/,
  );
  assert.equal(said({ counts: false, why: ['x'] }).holds, false);
  assert.match(said({ counts: false, why: ['x', 'y'] }).text, /CANNOT COUNT AS PROOF: x; y/);
  const online = said({ counts: false, online: { addresses: { api: 'https://api.test' } } });
  assert.equal(online.holds, true);
  assert.match(online.text, /network: ON, not sealed[\s\S]*addresses called: https:\/\/api\.test/);
  assert.match(
    said({
      seal: { start: { sealed: false, probe: null }, end: { sealed: false, reasons: [] } },
    }).text,
    /not sealed at the start, NOT sealed at the end/,
  );
  assert.match(
    said({ browser: { mode: 'host', sealed: false, note: '' } }).text,
    /browser: NOT sealed/,
  );
  assert.match(
    said({ evidence: [{ kind: 'video', large: true }, { kind: 'trace' }] }).text,
    /1 video, 0 screenshots, 1 trace in [^\n]*over 50 MB/,
  );
  assert.equal(said({ scenarios: [scenarioEnd('a', false, [])] }).holds, false);
});

const run = (more: Partial<RunRecord>, role = 'after'): Run => ({
  record: record({ role, ...more }),
  dir: '',
});
const shot = (name: string, verdict?: string, more: object = {}) => ({
  kind: 'screenshot',
  scenario: 'a',
  step: 1,
  name,
  verdict,
  ...more,
});

test('screenshots are same, changed, new, gone or noisy', () => {
  const b1 = run({ evidence: [shot('same'), shot('moved'), shot('lost'), shot('flaky')] });
  const b2 = run({
    evidence: [
      shot('same', 'same'),
      shot('moved', 'same'),
      shot('lost', 'same'),
      shot('flaky', 'changed'),
    ],
  });
  const after = run({
    run: 'r9',
    evidence: [
      shot('same', 'same'),
      shot('moved', 'changed', { diff: 'd.png' }),
      shot('flaky', 'same'),
      shot('added', 'written'),
    ],
  });
  const screens = compareScreens('a', [b1, b2, after]);
  assert.deepEqual(
    screens.map((s) => `${s.name}:${s.status}`),
    ['same:same', 'moved:changed', 'flaky:noisy', 'added:new', 'lost:gone'],
  );
  assert.equal(screens[1]?.diff, '.phaseproof/cache/sim/r9/evidence/d.png');
});

const compared = (
  c1: Captures,
  c2: Captures,
  c3: Captures,
  screens: readonly Screen[] = [],
): Judged => ({ name: 'a', captures: [c1, c2, c3], screens });
const screen = (status: ScreenStatus): Screen => ({ step: 'step-1', name: 's', status });

test('a field is noisy before it can be changed, and a rule may set it aside', () => {
  const seen = (x: number, y: number, z: number) =>
    verdictOf(compared({ call: { v: x } }, { call: { v: y } }, { call: { v: z } }), []);
  assert.equal(seen(1, 1, 1).status, 'unchanged');
  assert.equal(seen(1, 1, 2).status, 'changed');
  assert.equal(seen(1, 2, 3).status, 'noisy');
  const ignored = verdictOf(compared({ call: { v: 1 } }, { call: { v: 2 } }, { call: { v: 3 } }), [
    { scenario: 'a', capture: 'call', field: 'v', rule: 'ignore' },
  ]);
  assert.equal(ignored.status, 'unchanged');
  assert.equal(verdictOf(compared({}, {}, {}, [screen('gone')]), []).status, 'changed');
  assert.equal(verdictOf(compared({}, {}, {}, [screen('noisy')]), []).status, 'noisy');
});

test('a scenario that did not pass in any run is failed, naming the first such run', () => {
  const ok = run({}, 'before');
  const bad = run({
    scenarios: [scenarioEnd('a', false, [{ ok: false, n: 2, why: 'no answer' }])],
  });
  assert.equal(failedIn('a', [ok, ok, ok]), null);
  assert.equal(failedIn('a', [ok, ok, bad])?.note, 'after run: step 2 failed (no answer)');
  assert.equal(
    failedIn('a', [run({ scenarios: [] }), ok, bad])?.note,
    'before run: the scenario did not run',
  );
});

test('the report prints each verdict and what keeps the comparison from holding', () => {
  const changed: Verdict = {
    name: 'a',
    status: 'changed',
    changed: [{ capture: 'c', field: 'f', before: 1, after: 'x' }],
    noisy: [],
  };
  assert.deepEqual([...describe(changed)], ['a: changed  before 1  after x']);
  assert.deepEqual(
    [...describe({ ...changed, changed: [...changed.changed, ...changed.changed] })].slice(0, 2),
    ['a: changed', '  c.f  before 1  after x'],
  );
  assert.match(
    [
      ...describe({
        name: 'a',
        status: 'noisy',
        changed: [],
        noisy: [{ capture: 'c', field: 'f', was: 1, then: 2 }],
        screens: [screen('noisy')],
      }),
    ].join('\n'),
    /a: noisy\n {2}c\.f differs[^\n]*1 then 2[^\n]*\na \/ s: noisy {2}it differs/,
  );
  assert.deepEqual([...judge([changed], ['a'], [run({})])], []);
  assert.match(textValue(judge([changed], [], [])[0]), /does not list it/);
  assert.match(
    textValue(judge([{ ...changed, status: 'unchanged' }], ['a'], [])[0]),
    /did not change/,
  );
  assert.match(textValue(judge([], ['nope'], [])[0]), /not a scenario that ran/);
  assert.match(
    textValue(judge([], [], [run({ counts: false, why: ['w'] })])[0]),
    /the after run r1 cannot count as proof: w/,
  );
});
