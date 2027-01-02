// Phase 18, from the user's side: a small project in git, one command, and what it prints.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setField } from '../src/kernel';
import { cliAsync, commitAll, git, put, tempProject } from './helpers';

const TEST_COMMAND = 'node test/all.test.js';
const RUNNER_COMMAND = 'node --test test/all.test.js';
const PACKAGE = `${JSON.stringify({ name: 'shop', type: 'module', scripts: { test: TEST_COMMAND } })}\n`;

const PRICE = `export const total = (price, count) => {
  return price * count;
};

export const label = (name) => {
  return name;
};
`;
// Line 2 is tested below. Line 6 is not.
const PRICE_CHANGED = PRICE.replace('price * count', 'price * count + 5').replace(
  'return name;',
  'return name.trim();',
);

const testOf = (expected: number): string => `import assert from 'node:assert/strict';
import { label, total } from '../src/price.js';
assert.equal(total(10, 2), ${expected});
assert.equal(label('tea'), 'tea');
`;

type Files = Readonly<Record<string, string>>;

const write = (root: string, files: Files): void => {
  for (const [file, text] of Object.entries(files)) put(root, file, text);
};

const BEFORE: Files = {
  'package.json': PACKAGE,
  'src/price.js': PRICE,
  'test/all.test.js': testOf(20),
};
const AFTER: Files = { 'src/price.js': PRICE_CHANGED, 'test/all.test.js': testOf(25) };

// A repository that has never heard of phaseproof. What is in `after` is not committed.
const plainProject = (t: TestContext, before: Files, after: Files): string => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  write(root, before);
  commitAll(root);
  write(root, after);
  return root;
};

const unnoticed = (root: string, ...args: readonly string[]) =>
  cliAsync(root, 'unnoticed', 'HEAD', ...args);

// The text under one result's heading, up to the next heading or the line of counts.
const under = (heading: string, out: string): string =>
  new RegExp(
    `^${heading}\\b[^\\n]*\\n([\\s\\S]*?)(?=^[A-Z]{3}|^\\d+ noticed|$(?![\\s\\S]))`,
    'm',
  ).exec(out)?.[1] ?? '';

const counts = (out: string): string => /^\d+ noticed.*$/m.exec(out)?.[0] ?? '';

// The temporary folder of this test alone, so that whatever stays in it was left by the command.
const ownTemp = (t: TestContext): string => {
  const folder = tempProject(t);
  for (const name of ['TMPDIR', 'TMP', 'TEMP']) {
    const before = process.env[name];
    setField(process.env, name, folder);
    t.after(() => {
      if (before === undefined) Reflect.deleteProperty(process.env, name);
      else setField(process.env, name, before);
    });
  }
  return folder;
};

test('the change no test checks is listed, and the one a test checks is not', async (t) => {
  const root = plainProject(t, BEFORE, AFTER);
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(under('UNNOTICED', out), /src\/price\.js:6\b/);
  assert.match(under('UNNOTICED', out), /name\.trim\(\)/);
  assert.doesNotMatch(out, /src\/price\.js:2\b/);
  assert.match(counts(out), /^1 noticed, 1 unnoticed\b/);
  assert.match(out, /refactor/i, 'says that a clean refactor is listed too');
});

test('the project is left as it was, and nothing stays in the temporary folder', async (t) => {
  const root = plainProject(t, BEFORE, AFTER);
  const before = git(root, 'status', '--porcelain');
  const temp = ownTemp(t);
  const { code, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.equal(git(root, 'status', '--porcelain'), before);
  assert.equal(readFileSync(join(root, 'src/price.js'), 'utf8'), PRICE_CHANGED);
  assert.equal(existsSync(join(root, '.phaseproof')), false);
  assert.equal(git(root, 'worktree', 'list').trim().split('\n').length, 1);
  assert.deepEqual(readdirSync(temp), []);
});

test('undoing something another file imports is inconclusive, never noticed', async (t) => {
  const rate = 'export const START = 1;\n';
  const root = plainProject(
    t,
    { ...BEFORE, 'src/rate.js': rate },
    {
      'src/rate.js': `${rate}export const FEE = 5;\n`,
      'src/price.js': `import { FEE } from './rate.js';\n${PRICE.replace('price * count', 'price * count + FEE')}`,
      'test/all.test.js': testOf(25),
    },
  );
  for (const command of [TEST_COMMAND, RUNNER_COMMAND]) {
    const { code, out, err } = await unnoticed(root, '--test', command);
    assert.equal(code, 0, err);
    assert.match(under('INCONCLUSIVE', out), /src\/rate\.js:2\b/);
    assert.doesNotMatch(under('UNNOTICED', out), /src\/rate\.js/);
    assert.match(counts(out), /\b[1-9]\d* inconclusive\b/);
  }
});

test('a caller put back without the function it calls is inconclusive, never noticed', async (t) => {
  const source = (name: string, sum: string): string => `const ${name} = (price, count) => ${sum};

export const total = (price, count) => {
  return ${name}(price, count);
};

export const label = (name) => name;
`;
  const root = plainProject(
    t,
    { ...BEFORE, 'src/price.js': source('net', 'price * count') },
    { 'src/price.js': source('gross', 'price * count + 5'), 'test/all.test.js': testOf(25) },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(under('INCONCLUSIVE', out), /src\/price\.js:1\b/);
  assert.match(under('INCONCLUSIVE', out), /src\/price\.js:4\b/);
  assert.match(counts(out), /^0 noticed, 0 unnoticed\b/);
});

// In CommonJS a missing export is `undefined`, so the test fails on a wrong number and not on loading.
const commonTest = (expected: number): string => `const assert = require('node:assert/strict');
const { total } = require('../src/price.cjs');
assert.equal(total(10, 2), ${expected});
`;
const commonPrice = (sum: string): string => `const rates = require('./rate.cjs');

exports.total = (price, count) => {
  return ${sum};
};
`;
const COMMON = ['--test', 'node test/all.test.cjs'];

// How `rate.cjs` exports the fee, what it was before, and the line that undoing takes away.
const EXPORTS: readonly (readonly [form: string, before: string, after: string, line: number])[] = [
  ['rates.FEE', 'exports.START = 1;\n', 'exports.START = 1;\nexports.FEE = 5;\n', 2],
  ['rates', "'use strict';\n", "'use strict';\nmodule.exports = 5;\n", 2],
  [
    'rates.FEE',
    'module.exports = Object.freeze({\n  START: 1,\n});\n',
    'module.exports = Object.freeze({\n  START: 1,\n  FEE: 5,\n});\n',
    3,
  ],
];

test('CommonJS: undoing an export that another file uses is inconclusive', async (t) => {
  for (const [form, before, after, line] of EXPORTS) {
    const root = plainProject(
      t,
      {
        'package.json': PACKAGE,
        'src/rate.cjs': before,
        'src/price.cjs': commonPrice('price * count'),
        'test/all.test.cjs': commonTest(20),
      },
      {
        'src/rate.cjs': after,
        'src/price.cjs': commonPrice(`price * count + ${form}`),
        'test/all.test.cjs': commonTest(25),
      },
    );
    const { code, out, err } = await unnoticed(root, ...COMMON);
    assert.equal(code, 0, err);
    assert.match(under('INCONCLUSIVE', out), new RegExp(`src/rate\\.cjs:${line}\\b`), after);
    assert.match(counts(out), /^1 noticed, 0 unnoticed\b/, after);
  }
});

test('CommonJS: putting back the use of an export that is gone is inconclusive', async (t) => {
  const root = plainProject(
    t,
    {
      'package.json': PACKAGE,
      'src/rate.cjs': 'exports.EXTRA = 0;\n',
      'src/price.cjs': commonPrice('price * count + rates.EXTRA'),
      'test/all.test.cjs': commonTest(20),
    },
    {
      'src/rate.cjs': 'exports.FEE = 5;\n',
      'src/price.cjs': commonPrice('price * count + rates.FEE'),
      'test/all.test.cjs': commonTest(25),
    },
  );
  const { code, out, err } = await unnoticed(root, ...COMMON);
  assert.equal(code, 0, err);
  assert.match(under('INCONCLUSIVE', out), /src\/rate\.cjs:1\b/);
  assert.match(under('INCONCLUSIVE', out), /src\/price\.cjs:4\b/);
  assert.match(counts(out), /^0 noticed, 0 unnoticed\b/);
});

// The name stays and the way it is exported changes, so one side alone gets an object or `undefined`.
const oneValue = (fee: number): string => `const FEE = ${fee};\nmodule.exports = FEE;\n`;
const inObject = (fee: number): string => `const FEE = ${fee};\nmodule.exports = { FEE };\n`;
const bindTo = (name: string): string =>
  commonPrice('price * count + FEE').replace('const rates', `const ${name}`);

const SWITCHES: readonly (readonly [rate: string, price: string])[][] = [
  [
    [oneValue(4), bindTo('FEE')],
    [inObject(5), bindTo('{ FEE }')],
  ],
  [
    [inObject(4), bindTo('{ FEE }')],
    [oneValue(5), bindTo('FEE')],
  ],
  [
    ['module.exports = 4;\n', commonPrice('price * count + rates')],
    ['exports.FEE = 5;\n', commonPrice('price * count + rates.FEE')],
  ],
  [
    [
      'const api = { EXTRA: 4 };\nmodule.exports = api;\n',
      commonPrice('price * count + rates.EXTRA'),
    ],
    ['const api = { FEE: 5 };\nmodule.exports = api;\n', commonPrice('price * count + rates.FEE')],
  ],
];

test('CommonJS: one side of a change in how a value is exported is inconclusive', async (t) => {
  for (const [before, after] of SWITCHES) {
    assert.ok(before && after);
    const files = ([rate, price]: readonly [string, string], expected: number): Files => ({
      'src/rate.cjs': rate,
      'src/price.cjs': price,
      'test/all.test.cjs': commonTest(expected),
    });
    const root = plainProject(
      t,
      { 'package.json': PACKAGE, ...files(before, 24) },
      files(after, 25),
    );
    const { code, out, err } = await unnoticed(root, ...COMMON);
    assert.equal(code, 0, err);
    assert.match(under('INCONCLUSIVE', out), /src\/rate\.cjs:1\b/, after[0]);
    assert.match(under('INCONCLUSIVE', out), /src\/price\.cjs:\d/, after[0]);
    assert.match(counts(out), /^0 noticed, 0 unnoticed\b/, after[0]);
  }
});

// `rate.cjs` passes on what `source.cjs` exports. Both change, and `price.cjs` does not.
const PASSED_ON: readonly (readonly [form: string, before: string, after: string])[] = [
  [
    'rates.fee',
    "exports.fee = require('./source.cjs').EXTRA;\n",
    "exports.fee = require('./source.cjs').FEE;\n",
  ],
  [
    'rates',
    "module.exports = require('./source.cjs').EXTRA;\n",
    "module.exports = require('./source.cjs').FEE;\n",
  ],
];

test('CommonJS: one side of a rename that a file in between passes on is inconclusive', async (t) => {
  for (const [form, before, after] of PASSED_ON) {
    const root = plainProject(
      t,
      {
        'package.json': PACKAGE,
        'src/source.cjs': 'exports.EXTRA = 4;\n',
        'src/rate.cjs': before,
        'src/price.cjs': commonPrice(`price * count + ${form}`),
        'test/all.test.cjs': commonTest(24),
      },
      {
        'src/source.cjs': 'exports.FEE = 5;\n',
        'src/rate.cjs': after,
        'test/all.test.cjs': commonTest(25),
      },
    );
    const { code, out, err } = await unnoticed(root, ...COMMON);
    assert.equal(code, 0, err);
    assert.match(under('INCONCLUSIVE', out), /src\/source\.cjs:1\b/, after);
    assert.match(under('INCONCLUSIVE', out), /src\/rate\.cjs:1\b/, after);
    assert.match(counts(out), /^0 noticed, 0 unnoticed\b/, after);
  }
});

test('undoing half of a pair of braces is inconclusive, never noticed', async (t) => {
  const source = (open: string, close: string): string => `export const total = (price, count) => {
  let sum = 0;
${open}  sum += price * count;
${close}  return sum;
};
`;
  const check = (count: number, expected: number): string =>
    `import assert from 'node:assert/strict';\nimport { total } from '../src/price.js';\nassert.equal(total(10, ${count}), ${expected});\n`;
  const root = plainProject(
    t,
    { 'package.json': PACKAGE, 'src/price.js': source('', ''), 'test/all.test.js': check(2, 20) },
    { 'src/price.js': source('  if (count > 0) {\n', '  }\n'), 'test/all.test.js': check(-1, 0) },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(under('INCONCLUSIVE', out), /src\/price\.js:3\b/);
  assert.match(under('INCONCLUSIVE', out), /src\/price\.js:5\b/);
  assert.match(counts(out), /^0 noticed, 0 unnoticed\b/);
});

// The child's own error text is not printed, so the output shows only a wrong exit code.
test('a syntax error in a process the test starts is inconclusive, never noticed', async (t) => {
  const source = (open: string, close: string): string => `const count = Number(process.argv[2]);
${open}console.log(count);
${close}console.error('done');
`;
  const check = (count: number, expected: string): string =>
    `import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const run = spawnSync(process.execPath, ['src/cli.js', '${count}'], { encoding: 'utf8' });
assert.equal(run.status, 0);
assert.equal(run.stdout.trim(), '${expected}');
`;
  const root = plainProject(
    t,
    { 'package.json': PACKAGE, 'src/cli.js': source('', ''), 'test/all.test.js': check(2, '2') },
    { 'src/cli.js': source('if (count > 0) {\n', '}\n'), 'test/all.test.js': check(-1, '') },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(under('INCONCLUSIVE', out), /src\/cli\.js:2\b/);
  assert.match(under('INCONCLUSIVE', out), /src\/cli\.js:4\b/);
  assert.match(counts(out), /^0 noticed, 0 unnoticed\b/);
});

test('imports and code that nothing uses are counted, not listed', async (t) => {
  const rate = 'export const START = 1;\n';
  const helper = '\nfunction old(price) {\n  return price - 1;\n}\n';
  const root = plainProject(
    t,
    { ...BEFORE, 'src/rate.js': rate, 'src/price.js': `${PRICE}${helper}` },
    { ...AFTER, 'src/price.js': `import { START } from './rate.js';\n${PRICE_CHANGED}` },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(out, /\b2 changes left out\b/i);
  assert.match(under('UNNOTICED', out), /src\/price\.js:7\b/);
  assert.doesNotMatch(out, /src\/price\.js:1\b|rate\.js|function old/);
  assert.match(counts(out), /^1 noticed, 1 unnoticed\b/);
});

test('an import that now gives another value under the same name is tried', async (t) => {
  const from = (line: string): string => `${line}
export const total = (price, count) => price * count + FEE;
`;
  const swaps = [
    ["import { FEE } from './low.js';", "import { FEE } from './high.js';"],
    ["import { LOW as FEE } from './rates.js';", "import { HIGH as FEE } from './rates.js';"],
  ] as const;
  for (const [before, after] of swaps) {
    const root = plainProject(
      t,
      {
        'package.json': PACKAGE,
        'src/low.js': 'export const FEE = 0;\n',
        'src/high.js': 'export const FEE = 5;\n',
        'src/rates.js': 'export const LOW = 0;\nexport const HIGH = 5;\n',
        'src/price.js': from(before),
        'test/all.test.js':
          "import { total } from '../src/price.js';\nif (total(10, 2) < 20) throw new Error('low');\n",
      },
      { 'src/price.js': from(after) },
    );
    const { code, out, err } = await unnoticed(root);
    assert.equal(code, 0, err);
    assert.match(under('UNNOTICED', out), /src\/price\.js:1\b/, after);
  }
});

// Undoing the export alone does not load: the old import, which is not listed, has to come back too.
test('a rename across two files that no test checks is unnoticed', async (t) => {
  const price = (name: string): string => `import { ${name} } from './rate.js';

export const total = (price, count) => price * count + ${name};
`;
  const root = plainProject(
    t,
    {
      'package.json': PACKAGE,
      'src/rate.js': 'export const EXTRA = 4;\n',
      'src/price.js': price('EXTRA'),
      'test/all.test.js':
        "import { total } from '../src/price.js';\nif (total(10, 2) < 20) throw new Error('low');\n",
    },
    { 'src/rate.js': 'export const FEE = 5;\n', 'src/price.js': price('FEE') },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(out, /no test notices any of this change/i);
  assert.match(under('UNNOTICED', out), /src\/rate\.js:1\b/);
  assert.match(under('UNNOTICED', out), /src\/price\.js:3\b/);
  assert.match(out, /\b1 change left out\b/i);
});

// The quick test reads `label` and checks only `total`. The full one checks both.
const QUICK = testOf(25).replace("assert.equal(label('tea'), 'tea');", 'label(String(1));');
const FULL = `${testOf(25)}assert.equal(label(' tea'), 'tea');\n`;
const TWO_TESTS: Files = {
  ...AFTER,
  'test/all.test.js': QUICK,
  'test/full.test.js': FULL,
};

test('the second look tries what the quick tests did not notice', async (t) => {
  const root = plainProject(t, BEFORE, TWO_TESTS);
  const quick = await unnoticed(root, '--test', TEST_COMMAND);
  assert.equal(quick.code, 0, quick.err);
  assert.match(under('UNNOTICED', quick.out), /src\/price\.js:6\b/);
  assert.match(quick.out, /--then/);

  const both = await unnoticed(root, '--test', TEST_COMMAND, '--then', 'node test/full.test.js');
  assert.equal(both.code, 0, both.err);
  assert.equal(under('UNNOTICED', both.out), '');
  assert.match(counts(both.out), /^2 noticed, 0 unnoticed\b/);
});

test('a second command that fails by itself leaves the first answers as they are', async (t) => {
  const root = plainProject(t, BEFORE, {
    ...TWO_TESTS,
    'test/full.test.js': "throw new Error('no database');\n",
  });
  const { code, out, err } = await unnoticed(
    root,
    '--test',
    TEST_COMMAND,
    '--then',
    'node test/full.test.js',
  );
  assert.equal(code, 0, err);
  assert.match(under('UNNOTICED', out), /src\/price\.js:6\b/);
  assert.match(out, /second look[^\n]*fail/i);
});

test('a file the tests never read is not loaded, not unnoticed', async (t) => {
  const root = plainProject(
    t,
    { ...BEFORE, 'src/report.js': 'export const title = () => "Report";\n' },
    { ...AFTER, 'src/report.js': 'export const title = () => "Sales report";\n' },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(under('NOT LOADED', out), /src\/report\.js/);
  assert.doesNotMatch(under('UNNOTICED', out), /src\/report\.js/);
});

test('when only some changed files are read, the first line speaks for those alone', async (t) => {
  const root = plainProject(
    t,
    { ...BEFORE, 'src/report.js': 'export const title = () => "Report";\n' },
    {
      'src/price.js': PRICE.replace('return name;', 'return name.trim();'),
      'src/report.js': 'export const title = () => "Sales report";\n',
    },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(out, /no test notices the changes in the files the tests read/i);
  assert.doesNotMatch(out, /any of this change/i);
  assert.match(under('UNNOTICED', out), /src\/price\.js:6\b/);
  assert.match(under('NOT LOADED', out), /src\/report\.js/);
});

// This test is itself started by `node --test`, which tells a second one inside it to skip everything.
test('with the test runner of Node, the change a test checks is still noticed', async (t) => {
  const root = plainProject(t, BEFORE, AFTER);
  const { code, out, err } = await unnoticed(root, '--test', RUNNER_COMMAND);
  assert.equal(code, 0, err);
  assert.match(under('UNNOTICED', out), /src\/price\.js:6\b/);
  assert.match(counts(out), /^1 noticed, 1 unnoticed\b/);
});

test('a step whose load failures it cannot read is named', async (t) => {
  const root = plainProject(t, { ...BEFORE, 'tools/build.js': 'process.exitCode = 0;\n' }, AFTER);
  const command = `node tools/build.js && ${TEST_COMMAND}`;
  const { code, out, err } = await unnoticed(root, '--test', command);
  assert.equal(code, 0, err);
  assert.match(out, /tools\/build\.js.*broken import may count as noticed/i);
});

test('when the tests read none of the changed files, it never says that no test notices', async (t) => {
  const root = plainProject(
    t,
    { ...BEFORE, 'src/report.js': 'export const title = () => "Report";\n' },
    { 'src/report.js': 'export const title = () => "Sales report";\n' },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(under('NOT LOADED', out), /src\/report\.js/);
  assert.doesNotMatch(out, /no test notices/i);
  assert.match(counts(out), /^0 noticed, 0 unnoticed\b/);
});

test('with no base given, it covers what the branch added since the default branch', async (t) => {
  const root = plainProject(t, BEFORE, {});
  git(root, 'branch', '-M', 'main');
  git(root, 'switch', '-q', '-c', 'work');
  write(root, AFTER);
  commitAll(root);
  const { code, out, err } = await cliAsync(root, 'unnoticed');
  assert.equal(code, 0, err);
  assert.match(under('UNNOTICED', out), /src\/price\.js:6\b/);
  assert.match(counts(out), /^1 noticed, 1 unnoticed\b/);

  git(root, 'switch', '-q', 'main');
  const same = await cliAsync(root, 'unnoticed');
  assert.equal(same.code, 0, same.err);
  assert.match(same.out, /nothing changed[\s\S]*HEAD~1/i);
});

const stripsTypes: unknown = Reflect.get(process.features, 'typescript');
const noTypes = stripsTypes ? false : 'this Node does not run TypeScript';

test('TypeScript: code is tried, a change of types alone is not', { skip: noTypes }, async (t) => {
  const price = `type Price = number;

export const total = (price: Price, count: number): number => {
  return price * count;
};
`;
  const check = (expected: number): string =>
    `import assert from 'node:assert/strict';\nimport { total } from '../src/price.ts';\nassert.equal(total(10, 2), ${expected});\n`;
  const root = plainProject(
    t,
    { 'package.json': PACKAGE, 'src/price.ts': price, 'test/all.test.js': check(20) },
    {
      'src/price.ts': price
        .replace('type Price = number;', 'type Price = number | bigint;')
        .replace('price * count', 'Number(price) * count + 5'),
      'test/all.test.js': check(25),
    },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(counts(out), /^1 noticed, 0 unnoticed\b/);
});

test('undoing a part that makes the tests hang is inconclusive', async (t) => {
  const steps = `export const steps = (from) => {
  const seen = [];
  for (let left = from; left !== 0; left -= 2) seen[0] = left;
  return seen.length;
};
`;
  const check = (from: number): string =>
    `import assert from 'node:assert/strict';\nimport { steps } from '../src/steps.js';\nassert.equal(steps(${from}), 1);\n`;
  const root = plainProject(
    t,
    { 'package.json': PACKAGE, 'src/steps.js': steps, 'test/all.test.js': check(4) },
    { 'src/steps.js': steps.replace('left !== 0', 'left > 0'), 'test/all.test.js': check(3) },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(under('INCONCLUSIVE', out), /src\/steps\.js:3\b[\s\S]*did not finish/i);
  assert.match(counts(out), /^0 noticed, 0 unnoticed\b/);
});

test('a new file that git does not track yet is part of the change', async (t) => {
  const root = plainProject(t, BEFORE, {
    'src/stock.js': `export const left = (all, sold) => {
  return all - sold;
};

export const isLow = (count) => {
  return count < 3;
};
`,
    'test/all.test.js': `${testOf(20)}import { isLow, left } from '../src/stock.js';
assert.equal(left(5, 2), 3);
isLow(1);
`,
  });
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(under('UNNOTICED', out), /src\/stock\.js:[567]\b/);
  assert.doesNotMatch(under('UNNOTICED', out), /src\/stock\.js:[123]\b/);
});

test('when the tests pass with all of the change gone, it says that first', async (t) => {
  const root = plainProject(t, BEFORE, {
    'src/price.js': PRICE.replace('return name;', 'return name.trim();'),
  });
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(out, /no test notices any of this change/i);
  assert.match(under('UNNOTICED', out), /src\/price\.js:6\b/);
});

test('it does not speak for a deleted file, which it cannot try', async (t) => {
  const root = plainProject(
    t,
    { ...BEFORE, 'src/old.js': 'export const old = 1;\n' },
    { 'src/price.js': PRICE.replace('return name;', 'return name.trim();') },
  );
  git(root, 'rm', '-q', 'src/old.js');
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.doesNotMatch(out, /any of this change/i);
  assert.match(out, /no test notices the changes in the files the tests read/i);
  assert.match(out, /\b1 deleted file\b/i);
});

test('comments and formatting are not tried', async (t) => {
  const root = plainProject(t, BEFORE, {
    'src/price.js': `// Prices are in cents.\n${PRICE.replace('price * count', 'price  *  count')}`,
  });
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(out, /nothing to try/i);
  assert.equal(under('UNNOTICED', out), '');
});

test('tests that fail before anything is undone are a refusal, not a result', async (t) => {
  const root = plainProject(t, BEFORE, { 'src/price.js': PRICE_CHANGED });
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 1);
  assert.match(err, /tests fail before anything is undone/i);
  assert.equal(counts(out), '');
});

test('undoing a guard that a test relies on is noticed, although it ends in a TypeError', async (t) => {
  const first = 'export const first = (list) => {\n  return list[0];\n};\n';
  const check = (expected: string): string =>
    `import assert from 'node:assert/strict';\nimport { first } from '../src/first.js';\n${expected}`;
  const root = plainProject(
    t,
    {
      'package.json': PACKAGE,
      'src/first.js': first,
      'test/all.test.js': check('assert.equal(first([1]), 1);\n'),
    },
    {
      'src/first.js': first.replace('list[0]', 'list?.[0]'),
      'test/all.test.js': check('assert.equal(first(undefined), undefined);\n'),
    },
  );
  const { code, out, err } = await unnoticed(root);
  assert.equal(code, 0, err);
  assert.match(counts(out), /^1 noticed, 0 unnoticed\b/);
});

test('what the time limit cuts off is listed as not tried', async (t) => {
  const root = plainProject(t, BEFORE, AFTER);
  const { code, out, err } = await unnoticed(root, '--minutes', '0.0001');
  assert.equal(code, 0, err);
  assert.match(under('NOT TRIED', out), /src\/price\.js:2\b/);
  assert.match(under('NOT TRIED', out), /src\/price\.js:6\b/);
  assert.match(counts(out), /^0 noticed, 0 unnoticed\b.*\b2 not tried\b/);
});

test('without a test command it refuses and asks for one', async (t) => {
  const root = plainProject(t, { ...BEFORE, 'package.json': '{"type":"module"}\n' }, AFTER);
  const { code, err } = await unnoticed(root);
  assert.equal(code, 1);
  assert.match(err, /no test command[\s\S]*--test/i);
});
