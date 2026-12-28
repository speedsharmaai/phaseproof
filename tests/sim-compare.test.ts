import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { captures } from '../src/sim/io';
import { describe, judge, normalise } from '../src/sim';
import { compareScenario } from '../src/sim/io';
import { parseRunArgs } from '../src/sim';
import { runOnce, simRun } from '../src/sim/io';
import { setField, sha256, textValue, parseJson } from '../src/kernel';
import { git, tempProject } from './helpers';
import { HEALTH, edit, request, scenario, simRig, type RigOptions } from './sim-run-fake';
import type { Run } from '../src/sim/compare/captures';
import type { Verdict } from '../src/sim/compare/verdict';
import type { NoiseRule } from '../src/sim/environment/manifest-types';
import { dig, first, must } from './guards';

type Door = NonNullable<RigOptions['door']>;

type Played = { readonly ok?: boolean; readonly caps?: Readonly<Record<string, object>> };

function fakeRun(t: TestContext, played: Readonly<Record<string, Played>>, counts = true): Run {
  const dir = tempProject(t);
  const scenarios = Object.entries(played).map(([name, { ok = true, caps = {} }]) => {
    const steps = Object.entries(caps).map(([cap, values], i) => {
      const text = `${JSON.stringify({ capture: values })}\n`;
      mkdirSync(join(dir, name), { recursive: true });
      writeFileSync(join(dir, name, `step-${i + 1}.json`), text);
      return {
        n: i + 1,
        label: `step-${i + 1}`,
        ok,
        capture: cap,
        hash: sha256(text),
        ...(ok ? {} : { why: 'status' }),
      };
    });
    return {
      name,
      ok,
      steps: steps.length ? steps : [{ n: 1, ok, why: 'status' }],
      file: `${name}.json`,
      def: '',
    };
  });
  const record = {
    at: '',
    phase: '01',
    run: 'r',
    ref: 'head',
    role: 'x',
    commit: null,
    base: null,
    project: 'p',
    note: undefined,
    fingerprint: { before: null, after: null },
    seal: { start: { sealed: true, probe: null }, end: { sealed: true, reasons: [] } },
    sim: { before: '', after: '', signed: true },
    images: {},
    used: {},
    counts,
    why: ['because'],
    scenarios,
  };
  return { record, dir };
}
const three = (t: TestContext, values: readonly [object, object, object]): [Run, Run, Run] => {
  const run = (v: object) => fakeRun(t, { s: { caps: { c: v } } });
  return [run(values[0]), run(values[1]), run(values[2])];
};
const rule = (extra: Partial<NoiseRule> = {}): NoiseRule => ({
  scenario: 's',
  capture: 'c',
  field: 'f',
  rule: 'any-id',
  ...extra,
});
const ID = '8f14e45f-ceea-4672-9a5b-0d1e5e0c9d11';

test('a sort rule sorts by the field it names, not by the whole item', () => {
  const items = [
    { name: 'a', id: 2 },
    { name: 'b', id: 1 },
  ];
  assert.deepEqual(normalise(items, rule({ rule: 'sort', by: 'id' })), [
    { name: 'b', id: 1 },
    { name: 'a', id: 2 },
  ]);
});

test('an item without the field a sort rule names keeps its place, in either order', () => {
  const [full, bare] = [{ id: 7, name: 'a' }, { name: 'draft' }];
  for (const items of [
    [full, bare],
    [bare, full],
  ]) {
    assert.deepEqual(normalise(items, rule({ rule: 'sort', by: 'id' })), items);
  }
});

test('longer lists with an item that lacks the field are sorted as they always were', () => {
  // Such an order contradicts itself, so the way the list is sorted decides: Node 26 answers otherwise for toSorted.
  const before = (items: readonly { readonly id?: number }[]) =>
    [...items].sort((a, b) => (JSON.stringify(a.id) < JSON.stringify(b.id) ? -1 : 1));
  const lists = [
    [0, 2, null, 1],
    [1, 2, null, 0],
    [2, 1, null, 4, 0],
    [1, 2, null, 0, 4],
  ].map((ids) => ids.map((id) => (id === null ? { n: 3 } : { id })));
  for (const items of lists)
    assert.deepEqual(normalise(items, rule({ rule: 'sort', by: 'id' })), before(items));
});

test('noise rules: any-id, sort and the plain case', () => {
  assert.equal(normalise(ID, rule()), '<id>');
  assert.equal(normalise('not-an-id', rule()), 'not-an-id');
  assert.deepEqual(normalise([{ k: 'b' }, { k: 'a' }], rule({ rule: 'sort', by: 'k' })), [
    { k: 'a' },
    { k: 'b' },
  ]);
  assert.deepEqual(normalise([3, 1, 2], rule({ rule: 'sort' })), [1, 2, 3]);
  assert.equal(normalise(5, undefined), 5);
});

test('same, changed, noisy and failed are told apart, field by field', (t) => {
  assert.equal(
    compareScenario('s', three(t, [{ f: 1 }, { f: 1 }, { f: 1 }]), []).status,
    'unchanged',
  );
  const changed = compareScenario(
    's',
    three(t, [{ f: '10.01' }, { f: '10.01' }, { f: '10.02' }]),
    [],
  );
  assert.deepEqual(
    [changed.status, changed.changed[0]],
    ['changed', { capture: 'c', field: 'f', before: '10.01', after: '10.02' }],
  );
  assert.deepEqual(describe(changed), ['s: changed  before 10.01  after 10.02']);
  const noisy = compareScenario('s', three(t, [{ f: 1 }, { f: 2 }, { f: 3 }]), []);
  assert.deepEqual([noisy.status, noisy.changed.length, noisy.noisy[0]?.field], ['noisy', 0, 'f']);
  assert.match(
    describe(noisy).join('\n'),
    /c\.f differs between two runs of the same before image: 1 then 2/,
  );
  const failed = compareScenario(
    's',
    [
      fakeRun(t, { s: { caps: { c: {} } } }),
      fakeRun(t, { s: { ok: false } }),
      fakeRun(t, { s: { caps: { c: {} } } }),
    ],
    [],
  );
  assert.deepEqual(
    [failed.status, failed.note],
    ['failed', 'before (second run) run: step 1 failed (status)'],
  );
});

test('a rule covers exactly its field: an id that moves is not noise once the rule is there, any other field still is', (t) => {
  const runs = three(t, [
    { f: ID, g: 1 },
    { f: 'ffffffff-ceea-4672-9a5b-0d1e5e0c9d11', g: 1 },
    { f: '00000000-ceea-4672-9a5b-0d1e5e0c9d11', g: 1 },
  ]);
  assert.equal(compareScenario('s', runs, []).status, 'noisy');
  assert.equal(compareScenario('s', runs, [rule()]).status, 'unchanged');
  assert.equal(
    compareScenario('s', runs, [rule({ field: 'g' })]).status,
    'noisy',
    'a rule for another field covers nothing',
  );
  assert.equal(
    compareScenario('s', runs, [rule({ scenario: 'other' })]).status,
    'noisy',
    'nor one for another scenario',
  );
  assert.equal(
    compareScenario('s', three(t, [{ f: 1 }, { f: 2 }, { f: 3 }]), [rule({ rule: 'ignore' })])
      .status,
    'unchanged',
  );
  assert.equal(
    compareScenario('s', three(t, [{ f: ID }, { f: ID }, { f: 'plain' }]), [rule()]).status,
    'changed',
    'an id rule does not hide a value that stopped being an id',
  );
});

test('the verdict: a change not listed, a listed one that did not change, noise, failure and a record that cannot count each fail it', (t) => {
  const run = fakeRun(t, {});
  const row = (name: string, status: Verdict['status']) => ({
    name,
    status,
    changed: [],
    noisy: [],
  });
  assert.deepEqual(judge([row('a', 'changed')], ['a'], [run, run, run]), []);
  assert.match(
    textValue(judge([row('a', 'changed')], [], [run])[0]),
    /a changed, and \*\*Changes behaviour:\*\* in the scope does not list it/,
  );
  assert.match(
    textValue(judge([row('a', 'unchanged')], ['a'], [run])[0]),
    /a is listed under \*\*Changes behaviour:\*\* and did not change/,
  );
  assert.match(
    textValue(judge([row('a', 'unchanged')], ['b'], [run])[0]),
    /lists b, which is not a scenario that ran/,
  );
  assert.match(textValue(judge([row('a', 'noisy')], [], [run])[0]), /a is noisy/);
  assert.match(
    textValue(
      judge([{ ...row('a', 'failed'), note: 'after run: step 2 failed (status)' }], [], [run])[0],
    ),
    /a did not pass: after run: step 2/,
  );
  assert.match(
    textValue(judge([row('a', 'unchanged')], [], [fakeRun(t, {}, false)])[0]),
    /cannot count as proof: because/,
  );
});

test('what a step saw is read back only if it still matches the hash in its record', (t) => {
  const run = fakeRun(t, { s: { caps: { c: { f: 1 } } } });
  assert.deepEqual(captures(run, 's'), { c: { f: 1 } });
  writeFileSync(join(run.dir, 's', 'step-1.json'), `${JSON.stringify({ capture: { f: 2 } })}\n`);
  assert.throws(() => captures(run, 's'), /does not match the hash in its record/);
  writeFileSync(join(run.dir, 's', 'step-1.json'), '');
  assert.throws(() => captures(run, 's'), /does not match/);
  writeFileSync(join(run.dir, 's', 'step-1.json'), 'x');
  assert.throws(
    () => captures({ ...run, dir: join(run.dir, 'nowhere') }, 's'),
    /is missing from \.phaseproof\/cache\/sim/,
  );
});

test('sim run options', () => {
  assert.deepEqual(
    parseRunArgs(['--ref', 'base', '--before-image', 'app=orders:before', 'a', 'b']),
    { ref: 'base', images: { app: 'orders:before' }, names: ['a', 'b'] },
  );
  for (const bad of [
    ['--ref', 'tail'],
    ['--ref'],
    ['--bogus'],
    ['--before-image', 'app'],
    ['--before-image', 'app=;ls', '--ref', 'base'],
    ['--before-image', 'app=x'],
    ['--ref', 'base', '--before-image', 'app=a', '--before-image', 'app=b'],
  ])
    assert.throws(() => parseRunArgs(bad), /usage|goes with --ref base/, bad.join(' '));
});

const out = () => {
  const lines: string[] = [];
  return { lines, say: (l: string) => lines.push(l) };
};

test('a head run is tied to its code and its seal, keeps what steps saw in cache/, and puts no body in the record', async (t) => {
  const rig = await simRig(t, { door: () => ({ body: { ok: true, secret: 'swordfish' } }) });
  const { record, dir } = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'head', images: {}, names: [] },
    out().say,
  );
  assert.equal(record.counts, true, record.why.join());
  assert.deepEqual(
    [record.ref, record.role, record.seal.start.sealed, record.seal.end.sealed],
    ['head', 'after', true, true],
  );
  assert.match(textValue(record.fingerprint.before), /^[0-9a-f]{64}$/);
  assert.equal(record.fingerprint.before, record.fingerprint.after);
  assert.deepEqual(record.images['app']?.how, 'built here from the code as it is');
  assert.equal(record.images['app']?.id, 'sha256:appimg');
  assert.match(
    textValue(dig(rig.models[0]?.['services'], 'app', 'image')),
    /^pp-sim-[0-9a-f]{8}-after-app$/,
  );
  assert.equal(record.scenarios[0]?.steps[0]?.ok, true);
  const file = join(rig.root, '.phaseproof/runs/sim', `${record.run}.json`);
  assert.deepEqual(parseJson(readFileSync(file, 'utf8')), parseJson(JSON.stringify(record)));
  assert.doesNotMatch(readFileSync(file, 'utf8'), /swordfish|"ok":true,"secret/);
  assert.equal(
    sha256(readFileSync(join(dir, 'health', 'step-1.json'), 'utf8')),
    record.scenarios[0]?.steps[0]?.['hash'],
  );
  assert.equal(
    spawnSync('git', ['status', '--porcelain', '--', 'src'], { cwd: rig.root, encoding: 'utf8' })
      .stdout,
    '',
    'the run changed no source file',
  );
});

test('code edited while the run is in progress is recorded as such, and cannot count', async (t) => {
  const rig = await simRig(t);
  setField(rig, 'mutate', () => edit(rig.root, 'src/a.js', 'two\n'));
  const { record } = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'head', images: {}, names: [] },
    out().say,
  );
  assert.equal(record.counts, false);
  assert.deepEqual(record.why, ['code changed during the run']);
  assert.notEqual(record.fingerprint.before, record.fingerprint.after);
  edit(rig.root, 'src/a.js', 'one\n');
  await assert.rejects(
    () => simRun(rig.bench.env(rig.root), { args: [], out: out().say }),
    /this run cannot count as proof/,
  );
});

test('a seal that fails while the scenarios run is recorded, with the reason', async (t) => {
  const rig = await simRig(t);
  setField(rig, 'mutate', () => {
    setField(first(rig.fake.containers).NetworkSettings.Networks, 'extra', {});
  });
  const { record } = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'head', images: {}, names: [] },
    out().say,
  );
  assert.deepEqual(
    [record.counts, record.seal.start.sealed, record.seal.end.sealed],
    [false, true, false],
  );
  assert.match(textValue(record.seal.end.reasons[0]), /not to the sealed network alone/);
  assert.deepEqual(record.why, ['the simulation was not sealed when the run ended']);
});

test('an unapproved phase runs head only, says so, and cannot count; a worktree needs an approval', async (t) => {
  const rig = await simRig(t, { approve: false });
  const o = out();
  const { record } = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'head', images: {}, names: [] },
    o.say,
  );
  assert.match(
    textValue(o.lines[0]),
    /not approved yet, so this runs the code as it is \(--ref head\) and cannot count as proof/,
  );
  assert.equal(record.counts, false);
  await assert.rejects(
    () => runOnce(rig.bench.env(rig.root), { ref: 'base', images: {}, names: [] }, out().say),
    /no approval yet, so it has no base commit: only --ref head/,
  );
});

test('--ref base builds the approved commit in a temporary worktree and removes it, the image is named before, and the working tree is untouched', async (t) => {
  const rig = await simRig(t);
  edit(rig.root, 'src/a.js', 'newer\n');
  const before = git(rig.root, 'status', '--porcelain', '--', 'src', 'sim', 'phases');
  const inside: number[] = [];
  setField(rig, 'mutate', () => {
    inside.push(git(rig.root, 'worktree', 'list').trim().split('\n').length);
  });
  const { record } = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'base', images: {}, names: [] },
    out().say,
  );
  const context = textValue(dig(rig.models[0]?.['services'], 'app', 'build', 'context'));
  assert.notEqual(context, rig.root);
  assert.match(context, /phaseproof-base-.*tree$/);
  assert.match(textValue(dig(rig.models[0]?.['services'], 'app', 'image')), /-before-app$/);
  assert.match(
    textValue(record.images['app']?.how),
    /^built here from the base commit [0-9a-f]{12}$/,
  );
  assert.equal(record.role, 'before');
  assert.match(
    textValue(record.note),
    /old code with the current compose files and the current sim\//,
  );
  assert.equal(inside.at(-1), 2, 'the worktree existed while the run ran');
  assert.equal(git(rig.root, 'worktree', 'list').trim().split('\n').length, 1);
  assert.equal(git(rig.root, 'status', '--porcelain', '--', 'src', 'sim', 'phases'), before);
  assert.equal(existsSync(context), false);
  assert.equal(record.counts, true, record.why.join());
});

test('the worktree and the containers are removed when the run fails, and when it is interrupted', async (t) => {
  const rig = await simRig(t);
  setField(rig, 'failOn', /create/);
  await assert.rejects(
    () => runOnce(rig.bench.env(rig.root), { ref: 'base', images: {}, names: [] }, out().say),
    /could not create the simulation/,
  );
  assert.equal(git(rig.root, 'worktree', 'list').trim().split('\n').length, 1);
  assert.ok(rig.calls.some((c) => c.startsWith('rm -f -v')));
  setField(rig, 'failOn', null);
  const treesAtExit: number[] = [];
  const exit = t.mock.method(process, 'exit', () => {
    treesAtExit.push(git(rig.root, 'worktree', 'list').trim().split('\n').length);
  });
  setField(rig, 'mutate', () => {
    if (exit.mock.callCount() === 0) process.emit('SIGINT', 'SIGINT');
  });
  rig.calls.splice(0);
  await runOnce(rig.bench.env(rig.root), { ref: 'base', images: {}, names: [] }, out().say);
  assert.equal(exit.mock.calls[0]?.arguments[0], 130);
  assert.equal(treesAtExit.at(-1), 1, 'the interrupt removed the worktree before it left');
  assert.ok(
    rig.calls.some((c) => c.startsWith('rm -f -v')),
    'the interrupt removed the containers',
  );
  assert.equal(git(rig.root, 'worktree', 'list').trim().split('\n').length, 1);
});

test('a project that is itself a linked git worktree runs, builds its base in another worktree and leaves only itself', async (t) => {
  const rig = await simRig(t, { link: true });
  assert.match(
    readFileSync(join(rig.root, '.git'), 'utf8'),
    /^gitdir: /,
    'a .git file, not a folder',
  );
  const { record } = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'base', images: {}, names: [] },
    out().say,
  );
  assert.equal(record.counts, true, record.why.join());
  assert.equal(
    git(rig.root, 'worktree', 'list').trim().split('\n').length,
    2,
    'the main tree and this linked one',
  );
});

test('--before-image uses an existing image by id, refuses one that is not there or a service that is not built from the repo, and builds no worktree', async (t) => {
  const rig = await simRig(t);
  await assert.rejects(
    () =>
      runOnce(
        rig.bench.env(rig.root),
        { ref: 'base', images: { app: 'orders:before' }, names: [] },
        out().say,
      ),
    /orders:before for app is not present locally/,
  );
  rig.present.add('orders:before');
  const { record } = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'base', images: { app: 'orders:before' }, names: [] },
    out().say,
  );
  const app = dig(rig.models.at(-1)?.['services'], 'app');
  assert.deepEqual(
    [dig(app, 'image'), dig(app, 'pull_policy'), dig(app, 'build')],
    ['sha256:supplied', 'never', undefined],
  );
  assert.deepEqual(
    [record.images['app']?.how, record.images['app']?.ref],
    ['image supplied, not built here', 'orders:before'],
  );
  assert.equal(dig(app, 'build'), undefined);
  assert.match(
    textValue(dig(rig.models.at(-1)?.['services'], 'payments', 'build', 'context')),
    /phaseproof-base-.*tree$/,
    'what has no supplied image is built from the base commit',
  );
  assert.match(
    textValue(record.images['payments']?.how),
    /^built here from the base commit [0-9a-f]{12}$/,
  );
  assert.equal(git(rig.root, 'worktree', 'list').trim().split('\n').length, 1);
  rig.present.add('x:y');
  await assert.rejects(
    () =>
      runOnce(
        rig.bench.env(rig.root),
        { ref: 'base', images: { door: 'x:y' }, names: [] },
        out().say,
      ),
    /not built from the repo|not a service/,
  );
});

test('two runs get two records, and a refused run overwrites nothing', async (t) => {
  const rig = await simRig(t);
  const [a, b] = [
    await runOnce(rig.bench.env(rig.root), { ref: 'head', images: {}, names: [] }, out().say),
    await runOnce(rig.bench.env(rig.root), { ref: 'head', images: {}, names: [] }, out().say),
  ];
  assert.notEqual(a.record.run, b.record.run);
  const dir = join(rig.root, '.phaseproof/runs/sim');
  const before = Object.fromEntries(
    readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), 'utf8')]),
  );
  assert.equal(Object.keys(before).length, 2);
  for (const bad of [['nope'], ['health', 'nope']])
    await assert.rejects(
      () => runOnce(rig.bench.env(rig.root), { ref: 'head', images: {}, names: bad }, out().say),
      /no such scenario/,
    );
  const refused = await rig.bench.cliAsync(
    rig.root,
    'sim',
    'run',
    '--ref',
    'base',
    '--before-image',
    'app=missing:tag',
  );
  assert.notEqual(refused.code, 0);
  assert.deepEqual(
    Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), 'utf8')])),
    before,
  );
});

test('compare runs before twice and after once and says what changed, field by field; it fails on a change nobody listed', async (t) => {
  const total: Door = (_req, state) => ({
    body: { totalCents: state.created >= 3 ? 1002 : 1001 },
  });
  const sc = scenario([
    request('/orders', {
      says: 'Place.',
      capture: { name: 'total', pick: { amount: { path: 'json.totalCents', format: 'cents' } } },
    }),
  ]);
  const listed = await simRig(t, {
    scenarios: { 'order-total': sc, health: HEALTH },
    door: total,
    scope: '**Changes behaviour:** order-total',
  });
  const r = await listed.bench.cliAsync(listed.root, 'sim', 'compare');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^order-total: changed {2}before 10\.01 {2}after 10\.02$/m);
  assert.match(r.out, /^health: unchanged$/m);
  assert.match(r.out, /1 changed, 1 unchanged, 0 noisy, 0 failed/);
  assert.equal(listed.created, 3);
  assert.deepEqual(
    listed.models.map(
      (m) => must(/-(before|after)-app$/.exec(textValue(dig(m['services'], 'app', 'image'))))[1],
    ),
    ['before', 'before', 'after'],
  );
  assert.equal(git(listed.root, 'worktree', 'list').trim().split('\n').length, 1);
  assert.ok(
    readdirSync(join(listed.root, '.phaseproof/runs/sim')).some((f) => f.startsWith('compare-')),
  );

  const unlisted = await simRig(t, { scenarios: { 'order-total': sc }, door: total });
  const bad = await unlisted.bench.cliAsync(unlisted.root, 'sim', 'compare');
  assert.notEqual(bad.code, 0);
  assert.match(
    bad.err,
    /order-total changed, and \*\*Changes behaviour:\*\* in the scope does not list it/,
  );
  const stale = await simRig(t, { scope: '**Changes behaviour:** health' });
  assert.match(
    (await stale.bench.cliAsync(stale.root, 'sim', 'compare')).err,
    /health is listed under \*\*Changes behaviour:\*\* and did not change/,
  );
});

test('compare --before-image for one service still builds the others from the base commit, so a change only there is seen', async (t) => {
  const sc = scenario([request('/x', { capture: { name: 'c', pick: { v: 'json.v' } } })]);
  const rig = await simRig(t, {
    scenarios: { s: sc },
    door: (req, state) => ({
      body: {
        v: /phaseproof-base/.test(
          textValue(dig(state.models.at(-1)?.['services'], 'payments', 'build', 'context') ?? ''),
        )
          ? 1
          : 2,
      },
    }),
    scope: '**Changes behaviour:** s',
  });
  rig.present.add('x:y');
  const r = await rig.bench.cliAsync(rig.root, 'sim', 'compare', '--before-image', 'app=x:y');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^s: changed {2}before 1 {2}after 2$/m);
  assert.match(
    r.out,
    /^before: app is x:y \(sha256:\w+\), an image supplied, not built here; payments built here from the base commit [0-9a-f]{12}$/m,
  );
});

test('compare reports a capture that moves between two runs of the same image as noisy, until a rule covers it', async (t) => {
  const moving: Door = (_req, state) => ({ body: { stamp: `${state.created}` } });
  const sc = scenario([request('/x', { capture: { name: 'c', pick: { stamp: 'json.stamp' } } })]);
  const rig = await simRig(t, { scenarios: { s: sc }, door: moving });
  const r = await rig.bench.cliAsync(rig.root, 'sim', 'compare');
  assert.notEqual(r.code, 0);
  assert.match(
    r.out,
    /^s: noisy\n {2}c\.stamp differs between two runs of the same before image: "?1"? then "?2"?/m,
  );
  assert.match(r.err, /s is noisy, so a change in it cannot be trusted/);
  const covered = await simRig(t, {
    scenarios: { s: sc },
    door: moving,
    manifest: {
      noise: [
        { scenario: 's', capture: 'c', field: 'stamp', rule: 'ignore' },
        { scenario: 's', capture: 'c', field: 'other', rule: 'any-id' },
      ],
    },
  });
  assert.match(
    (await covered.bench.cliAsync(covered.root, 'sim', 'compare')).err,
    /noise\.1\.field: is not one of the fields that capture keeps/,
  );
});

test('compare refuses a before-image it cannot find, and a project with no approval', async (t) => {
  const rig = await simRig(t);
  assert.match(
    (await rig.bench.cliAsync(rig.root, 'sim', 'compare', '--before-image', 'app=missing:tag')).err,
    /not present locally/,
  );
  const open = await simRig(t, { approve: false });
  assert.match(
    (await open.bench.cliAsync(open.root, 'sim', 'compare')).err,
    /compare needs an approved phase/,
  );
});
