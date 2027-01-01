// Phase 17, the review and the gate: the entries with ids, the rulings and what the gate says.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { dependentsOf, idOf, outsideTouches } from '../src/affected/dependents';
import type { Entry } from '../src/affected/rank';
import { dependentsReport } from '../src/cli/dependent-words';
import { brokenDependent, judgeDependents } from '../src/closing/dependent-words';
import { dependentsJudged } from '../src/closing/io/dependents';
import { dependentRulings, rulings } from '../src/reviews/rulings';
import { isRecord, setField } from '../src/kernel';
import { cli, commitAll, git, gitProject, PASS, put, range, tempProject } from './helpers';

for (const key of Object.keys(process.env).filter((name) => name.startsWith('GIT_'))) {
  delete process.env[key];
}

const SCOPE = 'phases/phase-01-auth/scope.md';
const APPROVAL = '.phaseproof/approvals/phase-01.json';
const REVIEW = '.phaseproof/reviews/phase-01-code.md';
const LINKS = 'src/broken-links.js';
const READ = 'src/read.js';
const LINES = `**Touches:** src/vendors/\n\n**Used by:** ${READ} (takes any id), ${LINKS} (passes it on)`;

const entry = (path: string): Entry => ({ path, line: 2, names: ['messageId'] });

const write = (root: string, files: Readonly<Record<string, string>>): void => {
  for (const [file, text] of Object.entries(files)) put(root, file, text);
};

test('named files come with their use from the whole list, and ten others after them', () => {
  const others = range(12).map((at) => entry(`src/o${at}.js`));
  const { named, found, more } = dependentsOf({
    usedBy: [
      { path: 'src/late.js', reason: null },
      { path: 'src/quiet.js', reason: 'x' },
    ],
    entries: [...others, entry('src/late.js')],
    outside: [],
  });
  assert.deepEqual(
    named.map(({ path, line, names }) => [path, line, names]),
    [
      ['src/late.js', 2, ['messageId']],
      ['src/quiet.js', null, []],
    ],
  );
  assert.equal(found.length, 10);
  assert.deepEqual(
    more.map(({ path }) => path),
    ['src/o10.js', 'src/o11.js'],
  );
});

test('a named file that was changed outside the line is there once, in the last group', () => {
  const { named, outside } = dependentsOf({
    usedBy: [
      { path: READ, reason: 'x' },
      { path: READ, reason: 'x' },
      { path: LINKS, reason: null },
    ],
    entries: [],
    outside: [{ path: READ, kind: 'changed' }],
  });
  assert.deepEqual(
    named.map(({ path }) => path),
    [LINKS],
  );
  assert.deepEqual(outside, [{ id: idOf(READ), path: READ, kind: 'changed' }]);
});

test('paths that differ by case or Unicode form have their own ids', () => {
  const paths = ['a.js', 'A.js', 'caf\u00e9.js', 'cafe\u0301.js'];
  assert.equal(new Set(paths.map(idOf)).size, 4);
  assert.match(idOf('a.js'), /^[0-9a-f]{10}$/);
});

test('the last group is what the line does not cover, without what is open anyway', () => {
  const files = [
    'src/vendors/beta.js',
    'src/read.js',
    'package-lock.json',
    'dist/built.js',
    'sim/stub.js',
    'docs/a.md',
    'test/a.js',
    'src/__snapshots__/a.snap',
    '.phaseproof/config.json',
  ].map((path) => ({ path, kind: 'changed' as const }));
  assert.deepEqual(
    outsideTouches(files, ['src/vendors/'], ['docs/']).map(({ path }) => path),
    ['src/read.js', 'package-lock.json', 'dist/built.js', 'sim/stub.js'],
  );
  assert.deepEqual(outsideTouches(files, 'any', []), []);
  assert.deepEqual(outsideTouches(files, null, []), []);
});

const ID = '0123456789';
const section = (line: string): string | undefined =>
  dependentRulings(`## Dependents\n${line}\n`).get(ID);

test('only the word right after the id is a ruling, with the markup bound facts allow', () => {
  for (const line of [
    `- [${ID}] broken - src/a.js:4`,
    `- [${ID}] **broken**: it throws`,
    `- [${ID}]: \`broken\`, see a.js`,
    `- [${ID}] \u2014 Broken\u2014a.js:4`,
    `1. [${ID}] broken.`,
    `* [${ID}] broken (a.js:4)\r`,
  ]) {
    assert.equal(section(line), 'broken', line);
  }
  assert.equal(section(`- [${ID}] holds - src/broken-links.js:1 is not broken`), 'holds');
});

test('broken in a path, in a reason or in the template is no ruling', () => {
  for (const line of [
    `- [${ID}] src/broken-links.js:1  messageId`,
    `- [${ID}] broken-links.js:1  messageId`,
    `- [${ID}] broken/links.js  changed`,
    `- [${ID}] broken.js  new`,
    `- [${ID}] broken:3`,
    `- [${ID}] src/a.js still works, nothing broken`,
    `- [${ID}] holds | broken - the file:line that shows it`,
    `- [${ID}] holds/broken`,
  ]) {
    assert.equal(section(line), undefined, line);
  }
});

test('ruled twice, broken wins; outside the section nothing counts; an old review reads as before', () => {
  assert.equal(section(`- [${ID}] broken\n- [${ID}] holds`), 'broken');
  assert.equal(section(`- [${ID}] holds\n- [${ID}] broken`), 'broken');
  assert.equal(dependentRulings(`## Findings\n- [${ID}] broken\n`).size, 0);
  assert.equal(dependentRulings(`## Dependents\n## Findings\n- [${ID}] broken\n`).size, 0);
  assert.equal(dependentRulings(null).size, 0);
  assert.equal(dependentRulings(PASS).size, 0);
  assert.equal(rulings(`## Facts\n- [${ID}] holds - a.js:1\n`).get(ID), 'holds');
});

test('a section ends at the title of the other, in bold or as a heading', () => {
  const other = 'abcdefabcd';
  const facts = `- [${ID}] holds`;
  const files = `- [${other}] holds - src/broken-links.js:1`;
  for (const [first, second] of [
    ['**Facts**', '**Dependents**'],
    ['## Facts', '**Dependents**'],
    ['## Facts', '### Dependents'],
  ]) {
    const review = `${first}\n${facts}\n${second}\n${files}\n`;
    assert.deepEqual([...rulings(review)], [[ID, 'holds']], second);
    assert.deepEqual([...dependentRulings(review)], [[other, 'holds']], second);
  }
  const turned = `**Dependents**\n${files}\n**Facts**\n- [${ID}] broken\n`;
  assert.deepEqual([...dependentRulings(turned)], [[other, 'holds']]);
  assert.deepEqual([...rulings(turned)], [[ID, 'broken']]);
});

const dependents = dependentsOf({
  usedBy: [{ path: READ, reason: 'x' }],
  entries: range(11).map((at) => entry(`src/o${at}.js`)),
  outside: [{ path: 'src/billing.js', kind: 'changed' }],
});

test('the gate warns about what has no ruling, and names every broken file it asked about', () => {
  const none = judgeDependents({ dependents, why: null, rulings: new Map() });
  assert.deepEqual(none.broken, []);
  assert.equal(none.warnings.length, 2);
  assert.match(none.warnings[0] ?? '', /did not rule on.*src\/read\.js, src\/o0\.js/);
  assert.match(none.warnings[1] ?? '', /outside \*\*Touches:\*\*.*src\/billing\.js/);
  assert.doesNotMatch(none.warnings.join(), /o10/);

  // Found eleventh, and an id nobody was given.
  const unasked = [idOf('src/o10.js'), 'ffffffffff'];
  const ids = [idOf(READ), idOf('src/billing.js'), ...unasked];
  const rulingsHeld = new Map(ids.map((id) => [id, 'broken' as const]));
  const judged = judgeDependents({
    dependents,
    why: { ok: false, reason: 'no-git', cause: 'no-repository' },
    rulings: rulingsHeld,
  });
  assert.deepEqual(judged.broken, [READ, 'src/billing.js']);
  assert.match(brokenDependent(judged.broken), /src\/read\.js, src\/billing\.js.*broken/);
  assert.equal(judged.warnings.filter((each) => /not compared/.test(each)).length, 1);
  const [unlisted = ''] = judged.warnings.filter((each) => /not on the list now/.test(each));
  assert.ok(unlisted.endsWith(`: ${unasked.join(', ')}`), unlisted);
  assert.doesNotMatch(none.warnings.join(), /not on the list now/);
});

test('a long warning list is cut, and a broken one never is', () => {
  const usedBy = range(60).map((at) => ({ path: `src/u${at}.js`, reason: 'x' }));
  const many = dependentsOf({ usedBy, entries: [], outside: [] });
  const [warning = ''] = judgeDependents({
    dependents: many,
    why: null,
    rulings: new Map(),
  }).warnings;
  assert.match(warning, /src\/u49\.js and 10 more$/);
  const all = new Map(many.named.map(({ id }) => [id, 'broken' as const]));
  assert.equal(judgeDependents({ dependents: many, why: null, rulings: all }).broken.length, 60);
});

const report = (
  changed: number,
  listed = dependents,
  { all = false, common = [] }: { all?: boolean; common?: readonly string[] } = {},
): string =>
  dependentsReport({
    phased: {
      state: 'compared',
      since: { from: 'approval', commit: 'a'.repeat(40) },
      changed,
      isBelowTop: false,
      common,
      dependents: listed,
    },
    asked: { base: null, all },
    startsAt: null,
  });

test('the report has three groups with ids, and --all adds the rest without', () => {
  const short = report(1);
  assert.ok(short.includes(`- [${idOf(READ)}] ${READ}\n`), short);
  assert.ok(short.includes(`- [${idOf('src/o0.js')}] src/o0.js:2  messageId`), short);
  assert.ok(short.includes(`- [${idOf('src/billing.js')}] src/billing.js  changed`), short);
  assert.match(short, /1 more\. Add --all/);
  assert.match(short, /leads, found by name/);
  assert.match(report(1, dependents, { all: true }), /^- src\/o10\.js:2 {2}messageId$/m);
  const empty = dependentsOf({ usedBy: [], entries: [], outside: [] });
  assert.match(report(0, empty), /^Nothing changed since .*\nNo file to check/);
  assert.match(report(2, empty), /^No file to check since the commit this phase started on\.$/);
  const common = ['getUserById'];
  assert.match(report(2, empty, { common }), /^No file to check.*\nNot listed.*: getUserById\./);
  assert.doesNotMatch(report(2, dependents, { common }), /Not listed/);
});

const project = (root: string): string => {
  write(root, {
    [READ]: 'export const read = (messageId) => messageId;\n',
    [LINKS]: 'export const link = 1;\n',
    'src/billing.js': 'export const bill = 1;\n',
    'src/vendors/alpha.js': 'export const alpha = 1;\n',
    [SCOPE]: `# Phase 01\n\n${LINES}\n`,
  });
  return root;
};

const approve = (root: string): string => {
  const done = cli(root, 'approve', '01');
  assert.equal(done.code, 0, done.err);
  return root;
};

const withGit = (t: TestContext): string => {
  const root = project(gitProject(t));
  commitAll(root);
  return approve(root);
};

const withoutGit = (t: TestContext): string => {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  project(root);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  return approve(root);
};

const ruled = (...files: readonly (readonly [string, string])[]): string =>
  `${PASS}\n## Dependents\n${files.map(([file, word]) => `- [${idOf(file)}] ${word} - ${file}:1`).join('\n')}\n`;

const approvalOf = (root: string): Record<string, unknown> => {
  const raw: unknown = JSON.parse(readFileSync(join(root, APPROVAL), 'utf8'));
  assert.ok(isRecord(raw));
  return { ...raw };
};

const without = (record: Record<string, unknown>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));

const asked = (root: string, code: string | null = null, via: 'session' | 'fetched' = 'session') =>
  dependentsJudged(
    { root, phase: '01', approval: approvalOf(root) },
    { code: code ?? PASS, first: { ok: true, via } },
  );

// The command prints the named files and exits 0, and the gate asks about the same ones.
const onlyNamed = (root: string, why: RegExp, folder = root): void => {
  const { code, out, err } = cli(folder, 'affected');
  assert.equal(code, 0, err);
  assert.match(out, why);
  assert.ok(out.includes(`[${idOf(READ)}] ${READ}`), out);
  assert.ok(out.includes(`[${idOf(LINKS)}] ${LINKS}`), out);
  assert.doesNotMatch(out, /billing/);
  const { broken, warnings } = asked(root);
  assert.deepEqual(broken, []);
  assert.equal(warnings.length, 2, warnings.join('\n'));
  assert.match(warnings[0] ?? '', why.source.includes('not compared') ? why : /not compared/);
  assert.match(warnings[1] ?? '', /src\/read\.js, src\/broken-links\.js$/);
};

test('without git the named files are printed and asked about, from any folder', (t) => {
  const root = withoutGit(t);
  put(root, 'src/billing.js', 'export const bill = 2;\n');
  onlyNamed(root, /not compared.*not a git repository/);
  onlyNamed(root, /not a git repository/, join(root, 'src'));
  put(root, REVIEW, ruled([READ, 'broken']));
  const refused = cli(root, 'gate', '01');
  assert.equal(refused.code, 1);
  assert.match(refused.err, /src\/read\.js is broken/);
  put(root, REVIEW, ruled([READ, 'holds'], [LINKS, 'holds']));
  const passed = cli(root, 'gate', '01');
  assert.equal(passed.code, 0, passed.err);
  assert.match(passed.out, /not compared for dependents/);
  assert.doesNotMatch(passed.out, /did not rule on/);
});

test('approved before the first commit, the base stays missing after commits', (t) => {
  const unborn = tempProject(t);
  git(unborn, 'init', '-q');
  git(unborn, 'config', 'user.email', 't@example.com');
  git(unborn, 'config', 'user.name', 't');
  git(unborn, 'config', 'commit.gpgsign', 'false');
  cli(unborn, 'init', '--check', 'node -e "process.exit(0)"');
  put(unborn, '.phaseproof/reviews/phase-01-docs.md', PASS);
  const root = approve(project(unborn));
  onlyNamed(root, /not compared.*no commit yet/);
  commitAll(root);
  put(root, 'src/billing.js', 'export const bill = 2;\n');
  onlyNamed(root, /not compared.*not there to compare with/);
});

test('with the base gone or null, only the named files; a base that is typed has to exist', (t) => {
  const root = withGit(t);
  const approval = approvalOf(root);
  for (const base of ['0'.repeat(40), null]) {
    put(root, APPROVAL, JSON.stringify({ ...approval, base, head: null }));
    onlyNamed(root, /not compared.*not there to compare with/);
    const typed = cli(root, 'affected', 'nowhere');
    assert.equal(typed.code, 1);
    assert.match(typed.err, /no commit called "nowhere"/);
    assert.match(cli(root, 'affected', 'HEAD').out, /No file to check|Used by/);
  }
});

const refusedByGate = (root: string, why: RegExp): void => {
  const gate = cli(root, 'gate', '01');
  assert.equal(gate.code, 1, gate.out);
  assert.match(gate.err, why);
  assert.match(gate.err, /git status.*gate again/);
  assert.equal(existsSync(join(root, '.phaseproof/gates/phase-01.json')), false);
};

test('a git that cannot answer is refused by the command and by the gate', (t) => {
  const root = withGit(t);
  put(root, REVIEW, ruled([READ, 'holds'], [LINKS, 'holds']));
  writeFileSync(join(root, '.git/index'), 'not an index');
  const { code, err } = cli(root, 'affected');
  assert.equal(code, 1);
  assert.match(err, /git could not read this repository/);
  assert.throws(() => asked(root), /git could not read this repository/);
  refusedByGate(root, /git could not read this repository/);
});

// Root reads a file whatever its mode says.
const NEEDS_MODES = { skip: process.platform === 'win32' || process.getuid?.() === 0 };

test('an unreadable changed file is named, and closes the gate', NEEDS_MODES, (t) => {
  for (const [file, before, after] of [
    ['assets/a.bin', 'a\0b', 'x\0yz'],
    ['src/billing.js', 'export const bill = 1;\n', 'export const bill = 22;\n'],
  ] as const) {
    const root = project(gitProject(t));
    put(root, file, before);
    commitAll(root);
    approve(root);
    put(root, file, after);
    put(root, REVIEW, ruled([READ, 'holds'], [LINKS, 'holds']));
    chmodSync(join(root, file), 0);
    t.after(() => existsSync(join(root, file)) && chmodSync(join(root, file), 0o644));
    assert.match(cli(root, 'affected').err, new RegExp(file));
    refusedByGate(root, new RegExp(file));
    chmodSync(join(root, file), 0o644);
    const passed = cli(root, 'gate', '01');
    assert.equal(passed.code, 0, passed.err);
  }
});

test('in a project below the top, a broken ruling is refused though a binary changed', (t) => {
  const top = tempProject(t);
  const root = join(top, 'app');
  git(top, 'init', '-q', '-b', 'main');
  git(top, 'config', 'user.email', 't@example.com');
  git(top, 'config', 'user.name', 't');
  git(top, 'config', 'commit.gpgsign', 'false');
  put(root, 'assets/a.bin', 'a\0b');
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  project(root);
  // Not under **Used by:**, so it is asked about only when the changed files were compared.
  put(root, 'src/extra.js', 'export const extra = (messageId) => messageId;\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  commitAll(top);
  approve(root);
  put(root, 'src/vendors/alpha.js', 'export const alpha = (messageId) => messageId;\n');
  put(root, 'assets/a.bin', 'x\0yz');
  put(root, REVIEW, ruled([READ, 'holds'], [LINKS, 'holds'], ['src/extra.js', 'broken']));
  const refused = cli(root, 'gate', '01');
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.err, /src\/extra\.js is broken/);
});

test('an unreadable new file is named, and closes the gate', NEEDS_MODES, (t) => {
  const root = withGit(t);
  const file = 'src/vendors/beta.js';
  put(root, file, 'export const beta = (messageId) => messageId;\n');
  put(root, REVIEW, ruled([READ, 'holds'], [LINKS, 'holds']));
  chmodSync(join(root, file), 0);
  t.after(() => existsSync(join(root, file)) && chmodSync(join(root, file), 0o644));
  const { code, err } = cli(root, 'affected');
  assert.equal(code, 1);
  assert.match(err, /src\/vendors\/beta\.js could not be read/);
  assert.throws(() => asked(root), /src\/vendors\/beta\.js could not be read/);
  const gate = cli(root, 'gate', '01');
  assert.equal(gate.code, 1, gate.out);
  assert.match(gate.err, /beta\.js/);
  chmodSync(join(root, file), 0o644);
  assert.equal(cli(root, 'gate', '01').code, 0);
});

test(
  'a base commit that cannot be read closes the gate, as one that is gone does not',
  NEEDS_MODES,
  (t) => {
    const root = withGit(t);
    const base = git(root, 'rev-parse', 'HEAD').trim();
    put(root, 'src/billing.js', 'export const bill = 2;\n');
    commitAll(root);
    const object = join(root, '.git/objects', base.slice(0, 2), base.slice(2));
    chmodSync(object, 0);
    t.after(() => existsSync(object) && chmodSync(object, 0o444));
    assert.match(cli(root, 'affected').err, /git could not read this repository/);
    assert.throws(() => asked(root), /git could not read this repository/);
  },
);

test('a git that refuses the owner of the folder is a git that failed', (t) => {
  const root = withGit(t);
  put(root, REVIEW, ruled([READ, 'holds'], [LINKS, 'holds']));
  const before = ['GIT_TEST_ASSUME_DIFFERENT_OWNER', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM'];
  setField(process.env, 'GIT_TEST_ASSUME_DIFFERENT_OWNER', '1');
  setField(process.env, 'GIT_CONFIG_GLOBAL', join(root, 'no-config'));
  setField(process.env, 'GIT_CONFIG_NOSYSTEM', '1');
  try {
    assert.match(cli(root, 'affected').err, /dubious ownership/);
    assert.throws(() => asked(root), /dubious ownership/);
  } finally {
    for (const name of before) delete process.env[name];
  }
});

test('the gate compares with the approval, whatever was committed or typed since', (t) => {
  const root = withGit(t);
  put(root, 'src/billing.js', 'export const bill = 2;\n');
  commitAll(root);
  assert.match(cli(root, 'affected').out, /\] src\/billing\.js {2}changed/);
  assert.doesNotMatch(cli(root, 'affected', 'HEAD').out, /billing/);
  put(root, REVIEW, ruled([READ, 'holds'], [LINKS, 'holds']));
  for (const time of ['first', 'again']) {
    const gate = cli(root, 'gate', '01');
    assert.equal(gate.code, 0, `${time}: ${gate.err}`);
    assert.match(gate.out, /outside \*\*Touches:\*\*.*src\/billing\.js/);
    assert.doesNotMatch(gate.out, /did not rule on/);
  }
  assert.doesNotMatch(cli(root, 'affected').out, /\[[0-9a-f]{10}\]/, 'the phase is over');
});

test('a review a script fetched has no rulings', (t) => {
  const root = withGit(t);
  const review = ruled([READ, 'broken'], [LINKS, 'holds']);
  assert.deepEqual(asked(root, review).broken, [READ]);
  const fetched = asked(root, review, 'fetched');
  assert.deepEqual(fetched.broken, []);
  assert.match(fetched.warnings.join(), /src\/read\.js, src\/broken-links\.js/);
});

test('a moved file counts twice, and with Used by alone there is no last group', (t) => {
  const root = withGit(t);
  git(root, 'mv', 'src/billing.js', 'src/money.js');
  git(root, 'mv', READ, 'src/reader.js');
  const { out } = cli(root, 'affected');
  assert.match(out, /\] src\/billing\.js {2}deleted/);
  assert.match(out, /\] src\/money\.js {2}new/);
  assert.equal(out.split(`] ${READ}`).length, 2, 'named and outside, printed once');
  assert.match(out, /\] src\/read\.js {2}deleted/);

  put(root, APPROVAL, JSON.stringify(without(approvalOf(root), 'touches')));
  const named = cli(root, 'affected').out;
  assert.doesNotMatch(named, /outside|money/);
  assert.ok(named.includes(`[${idOf(READ)}] ${READ}`), named);
});

test('with Touches alone the names still find the others, and without either nothing is new', (t) => {
  const root = withGit(t);
  put(root, 'src/vendors/beta.js', 'export const beta = (messageId) => messageId;\n');
  const approval = approvalOf(root);
  const touchesOnly = without(approval, 'usedBy');
  put(root, APPROVAL, JSON.stringify(touchesOnly));
  assert.match(cli(root, 'affected').out, /\[[0-9a-f]{10}\] src\/read\.js:1 {2}messageId/);
  put(root, APPROVAL, JSON.stringify(without(touchesOnly, 'touches')));
  assert.doesNotMatch(cli(root, 'affected').out, /\[[0-9a-f]{10}\]/);
  assert.deepEqual(asked(root), { broken: [], warnings: [] });
});

test('a named file that is not there any more is printed as such, under the same id', (t) => {
  const root = withGit(t);
  const approval = approvalOf(root);
  put(root, APPROVAL, JSON.stringify(without(approval, 'touches')));
  renameSync(join(root, READ), join(root, 'src/reader.js'));
  const gone = `- [${idOf(READ)}] ${READ}  no longer there`;
  assert.ok(cli(root, 'affected').out.split('\n').includes(gone));
  put(root, APPROVAL, JSON.stringify({ ...without(approval, 'touches'), base: null, head: null }));
  const named = cli(root, 'affected').out.split('\n');
  assert.ok(named.includes(gone), named.join('\n'));
  assert.ok(named.includes(`- [${idOf(LINKS)}] ${LINKS}`), named.join('\n'));
});
