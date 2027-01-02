// Phase 18, section 2: splitting a change into parts and undoing them.
import assert from 'node:assert/strict';
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, rmSync } from 'node:fs';
import { statSync, symlinkSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, type TestContext } from 'node:test';
import { hunksByPath } from '../src/affected';
import { judgeWith, type Convert } from '../src/unnoticed/effect';
import { namedFunctions } from '../src/unnoticed/functions';
import { byNode, converterFor, nodeStrip } from '../src/unnoticed/io/converter';
import { readSplit, type Split } from '../src/unnoticed/io/read';
import { partsOf, undo, type Part } from '../src/unnoticed/parts';
import { readDiff } from '../src/affected/io';
import { signature } from '../src/unnoticed/same';
import { scan } from '../src/unnoticed/scan';
import type { SourceFile } from '../src/unnoticed/split';
import { exportsOf } from '../src/unnoticed/exports';
import type { Bench } from '../src/unnoticed/bench';
import { benchIn } from '../src/unnoticed/io/bench';
import { testCommandOf, warningsFor } from '../src/unnoticed/io/commands';
import { makeCopy } from '../src/unnoticed/io/copy';
import { bringModules, modulesOnTheWay } from '../src/unnoticed/io/modules';
import { runUnnoticed, type Options } from '../src/unnoticed/io/session';
import { judgeRun } from '../src/unnoticed/judge';
import { lookAt } from '../src/unnoticed/look';
import { missingIn } from '../src/unnoticed/missing';
import { changedNames } from '../src/unnoticed/names';
import { failureOf, hasPassed, hasSkippedTests, linesOf, type Run } from '../src/unnoticed/output';
import { stepsIn } from '../src/unnoticed/steps';
import { setField } from '../src/kernel';
import { commitAll, git, put, tempProject, waitFor } from './helpers';
import { UNNOTICED_CHILD } from './places';

for (const key of Object.keys(process.env).filter((name) => name.startsWith('GIT_'))) {
  delete process.env[key];
}

type Files = Readonly<Record<string, string | Buffer>>;

const write = (root: string, files: Files): void => {
  for (const [file, text] of Object.entries(files)) put(root, file, text);
};

// `after` is not committed.
const repository = (t: TestContext, before: Files, after: Files): string => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'config', 'core.autocrlf', 'false');
  write(root, { 'README.md': 'x\n', ...before });
  commitAll(root);
  write(root, after);
  return root;
};

const splitOf = (t: TestContext, before: Files, after: Files): Split =>
  readSplit(repository(t, before, after), 'HEAD', ['docs/']);

const onlyFile = (split: Split): SourceFile => {
  assert.equal(split.files.length, 1);
  const [file] = split.files;
  assert.ok(file);
  return file;
};

// One file, before and after.
const change = (t: TestContext, before: string, after: string, path = 'src/a.js'): SourceFile =>
  onlyFile(splitOf(t, { [path]: before }, { [path]: after }));

const shown = (file: SourceFile, part: Part): string =>
  file.current.slice(part.start, part.end).trim();

const words = (source: string): readonly string[] | null =>
  scan(source, true)?.map(({ text }) => text) ?? null;

test('the scanner reads strings, templates, regular expressions and comments', () => {
  assert.deepEqual(words('a = \'x//y\' + "/*" // c\n/* d */ b'), [
    'a',
    '=',
    "'x//y'",
    '+',
    '"/*"',
    'b',
  ]);
  assert.deepEqual(words('`a${`b${c}d`}e${{ f: 1 }.f}g`'), [
    '`a${',
    '`b${',
    'c',
    '}d`',
    '}e${',
    '{',
    'f',
    ':',
    '1',
    '}',
    '.',
    'f',
    '}g`',
  ]);
  assert.deepEqual(words('x = /[/]}\\/`/g; y = a / b / c'), [
    'x',
    '=',
    '/[/]}\\/`/',
    'g',
    ';',
    'y',
    '=',
    'a',
    '/',
    'b',
    '/',
    'c',
  ]);
  assert.deepEqual(
    words('if (a) /\\)/.test(b); c = (d) / 2; e = f! / 2; g++ / 2')?.filter((w) =>
      w.startsWith('/'),
    ),
    ['/\\)/', '/', '/', '/'],
  );
  assert.deepEqual(
    words('function f() {}\n/}/.test(a); o = { n: 1 } / 2')?.filter((w) => w.startsWith('/')),
    ['/}/', '/'],
  );
  assert.deepEqual(words('/* a \\*/ b /*/ c */ /**/ d'), ['b', 'd']);
});

test('the scanner reads elements, and not the generics of TypeScript', () => {
  assert.deepEqual(words('x = <a b="}" c={d}>it\'s {e} <f/> </a>;'), [
    'x',
    '=',
    '<',
    'a',
    'b',
    '=',
    '"}"',
    'c',
    '=',
    '{',
    'd',
    '}',
    '>',
    "it's ",
    '{',
    'e',
    '}',
    ' ',
    '<',
    'f',
    '/',
    '>',
    ' ',
    '<',
    '/',
    'a',
    '>',
    ';',
  ]);
  assert.ok(words('x = <T,>(a: T) => a; y = <T extends object>(b: T) => b'));
  assert.ok(words('x = <>{"a"}</>'));
  assert.ok(words('type F = <T>(x: T) => T;'));
  assert.ok(scan("const a = <T>(b) => 'x';", false));
});

test('the scanner says when it cannot be sure', () => {
  for (const source of ['a = "x', 'f(', 'f(]', '`a${b`', '/* a', 'x = /a\n', 'x = <a>', '}']) {
    assert.equal(words(source), null, source);
  }
  assert.ok(words('a // no newline after this'));
});

test('long and hostile input is read without running out of stack', () => {
  const size = 200_000;
  const pieces = ['(', '`${', '{', '<a>', '/', '"', '\\', '/*', 'a => ', '`', '<', 'class '];
  for (const piece of [
    ...pieces,
    'a => b =\n',
    'const a = () => b < c, d\n',
    '@a ',
    'type a = ',
    'interface a ',
  ]) {
    const source = piece.repeat(Math.ceil(size / piece.length));
    const tokens = scan(source, true);
    if (tokens) namedFunctions(source, tokens);
  }
  const deep = `${'('.repeat(size)}${')'.repeat(size)}`;
  assert.equal(scan(deep, true)?.length, size * 2);
  const many = 'const f = () => 1\n'.repeat(20_000);
  assert.equal(namedFunctions(many, scan(many, true) ?? []).length, 20_000);
});

// The source of each function as it is emptied: its first line, and what replaces what.
const functionsIn = (source: string): readonly string[] =>
  namedFunctions(source, scan(source, false) ?? []).map(
    ({ line, endLine, start, end, empty }) =>
      `${line}-${endLine} ${source.slice(start, end).replace(/\s+/g, ' ')} -> ${empty}`,
  );

test('each kind of function is found, with what it is emptied to', () => {
  const cases: readonly (readonly [source: string, found: string])[] = [
    ['function a(x) { return x }', '1-1 { return x } -> {}'],
    ['export default async function a() {\n  b()\n}', '1-3 { b() } -> {}'],
    ['export function* a() { yield 1 }', '1-1 { yield 1 } -> {}'],
    ['export const a = (x) => {\n  return x;\n};', '1-3 { return x; } -> {}'],
    ['const a = async x => x + 1;', '1-1 x + 1 -> undefined'],
    ['const a = (x) => ({\n  x,\n});', '1-3 ({ x, }) -> undefined'],
    ['const a = (x) => x\n  .trim()\nb()', '1-2 x .trim() -> undefined'],
    ['const a = function () { return 1 };', '1-1 { return 1 } -> {}'],
    ['const a: (x: string) => void = (x) => { b(x) };', '1-1 { b(x) } -> {}'],
    ['const a = <T,>(x: T): { y: T } => { return { y: x } };', '1-1 { return { y: x } } -> {}'],
    ['exports.a = function () { return 1 };', '1-1 { return 1 } -> {}'],
    ['module.exports.a = () => 1;', '1-1 1 -> undefined'],
    ['function a(): { b: number } {\n  return c;\n}', '1-3 { return c; } -> {}'],
    ['function a(x): x is Promise<{ y: 1 }> {\n  return true;\n}', '1-3 { return true; } -> {}'],
    ['const a = (x): string => x;', '1-1 x -> undefined'],
  ];
  for (const [source, found] of cases) assert.deepEqual(functionsIn(source), [found], source);
});

const CLASS = `export class A<T extends B> {
  count = 0
  constructor(x) {
    this.x = x;
  }
  static async make<U>(u: U): Promise<A<U>> {
    return new A(u);
  }
  get size() { return 1 }
  set size(v) { this.v = v }
  #hidden() { return 2 }
  handler = (e) => { e() };
  private on: (e: Event) => void = noop;
  *[Symbol.iterator]() { yield 1 }
  'quoted name'() {}
}
class C extends D {
  constructor(x) {
    super(x);
    this.y = 1;
  }
}
`;

test('methods, accessors, fields and constructors of a class are split off', () => {
  assert.deepEqual(functionsIn(CLASS), [
    '3-5 { this.x = x; } -> {}',
    '6-8 { return new A(u); } -> {}',
    '9-9 { return 1 } -> {}',
    '10-10 { this.v = v } -> {}',
    '11-11 { return 2 } -> {}',
    '12-12 { e() } -> {}',
    '14-14 { yield 1 } -> {}',
    '15-15 {} -> {}',
    '18-21 { super(x); this.y = 1; } -> { super(...arguments); }',
  ]);
});

test('the arrow of a type hides nothing, and a type has no functions', () => {
  const typed = `const CALLS: Record<string, (a: string) => object> = {
  one: (a) => ({ a }),
};`;
  assert.deepEqual(functionsIn(typed), ['2-2 ({ a }) -> undefined']);
  const alias = `type A = Readonly<{
  out: (text: string) => void;
}>;
type B = C | {
  run: () => void;
  stop(): void;
};`;
  assert.deepEqual(functionsIn(alias), []);
  const others = [
    'export const hook: {\n  s?: (f: () => void) => Scope\n  r?: <T>(fn: () => T) => T\n} = {}',
    'const A = ({\n  remove,\n}: {\n  remove: (id: string) => void\n}) => {}',
    'type Options<T = unknown> = {\n  socket?: (a: T) => Socket\n}',
    'type Ws<S> = S extends X\n  ? {\n      open: (a?: S) => Socket\n    }\n  : {}',
  ];
  assert.deepEqual(
    others.map((source) => functionsIn(source).length),
    [0, 1, 0, 0],
  );
  const after = 'type H = (a: string) => Promise<string>\nexport const f = async () => {}';
  assert.deepEqual(functionsIn(after), ['2-2 {} -> {}']);
});

test('a decorated method starts at its first decorator', () => {
  const above = `class A {
  @a.Get('/x', { y: 1 })
  @b
  find() { return 1 }
}`;
  assert.deepEqual(functionsIn(above), ['2-4 { return 1 } -> {}']);
  const beside = `class A {
  @Input() set x(v) { this.v = v }
  @Input() on = () => 1;
}`;
  assert.deepEqual(functionsIn(beside), ['2-2 { this.v = v } -> {}', '3-3 1 -> undefined']);
});

test('what is inside a function, and a callback, are not split off', () => {
  const object = `export const api = {
  one() { return 1 },
  two: () => 2,
  three: function () { return 3 },
  nested: { four: async () => 4 },
};`;
  // `four` does not have its line to itself.
  assert.equal(functionsIn(object).length, 3);
  const inside = `function a() {
  const b = () => 1;
  function c() {}
  return { d() {} };
}`;
  assert.equal(functionsIn(inside).length, 1);
  const notSplit = [
    "app.get('/x', (req, res) => {\n  const a = () => 1;\n});",
    'run(function named() {\n  return 1\n});',
    'items.map((x) => ({\n  f: () => x,\n}));',
    'const a = wrap(() => {\n  b();\n});',
    'const a = function () {}.bind(x);',
    'const a = () => 1, b = () => 2;',
    'let a = () => 1;',
    'if (x) {\n  y();\n}',
    'switch (x) {\n  default: {\n  }\n}',
    'type F = (a: A) => void;',
    'interface I {\n  a: () => void;\n  b(): void;\n}',
    'abstract class A {\n  abstract a(): void;\n}',
    'const a = () => b < c, d;',
  ];
  for (const source of notSplit) assert.deepEqual(functionsIn(source), [], source);
  // One that cannot be told apart does not hide the ones after it.
  assert.deepEqual(functionsIn('const a = () => b < c, d\nfunction e() {}'), ['2-2 {} -> {}']);
});

test('a block that only added lines is split around each new function', (t) => {
  const added = `import x from './x.js';

// About the limit.
const LIMIT = 3;

export function first(a) {
  return a + LIMIT;
}

export const second = (a) => a * x;

export class Third extends Base {
  constructor() {
    super();
    this.n = 1;
  }
}
`;
  const file = change(t, 'export const kept = 1;\n', `export const kept = 1;\n${added}`);
  assert.deepEqual(
    file.parts.map((part) => [part.line, part.endLine, part.kind, part.replacement]),
    [
      [2, 6, 'lines', ''],
      [7, 9, 'emptied', '{}'],
      [11, 11, 'emptied', 'undefined'],
      [13, 13, 'lines', ''],
      [14, 17, 'emptied', '{ super(...arguments); }'],
      [18, 18, 'lines', ''],
    ],
  );
  const [, first] = file.parts;
  assert.ok(first);
  assert.match(undo(file.current, [first]), /export function first\(a\) \{\}\n\nexport const/);
});

test('a block that took lines out is one part, put back whole', (t) => {
  const file = change(
    t,
    'const a = 1;\nconst b = 2;\nuse(a, b);\n',
    'function c() {\n  return 3;\n}\nfunction d() {}\nuse(c, d);\n',
  );
  assert.deepEqual(
    file.parts.map(({ kind, replacement }) => [kind, replacement]),
    [['lines', 'const a = 1;\nconst b = 2;\nuse(a, b);\n']],
  );
});

test('a function whose end is not certain is undone by its lines', (t) => {
  const file = change(t, 'a();\n', 'a();\nconst b = () => c < d, e;\n');
  assert.deepEqual(
    file.parts.map(({ kind, line }) => [kind, line]),
    [['lines', 2]],
  );
  const broken = change(t, 'a();\n', 'a();\nfunction b() {\n  return "x\n}\n');
  assert.equal(broken.parts.length, 1);
});

test('comments and formatting are skipped', (t) => {
  const pairs: readonly (readonly [before: string, after: string])[] = [
    ['a(1);\n', '// why\na(1); /* more */\n'],
    ['a(x, y);\n', 'a(\n  x,\n  y,\n);\n'],
    ['x = <p>\n  a b\n</p>;\n', 'x = <p>\n      a b\n    </p>;\n'],
    ['f(a)\n\ng()\n', 'f(a)\ng()\n'],
  ];
  for (const [before, after] of pairs) {
    assert.deepEqual(change(t, before, after).parts, [], after);
  }
});

test('formatting that changes what runs is tried', (t) => {
  const pairs: readonly (readonly [before: string, after: string])[] = [
    ['return a;\n', 'return\na;\n'],
    ['x = a + +b;\n', 'x = a ++b;\n'],
    ['x = `a b`;\n', 'x = `a  b`;\n'],
    ['x = <p>a b</p>;\n', 'x = <p>a  b</p>;\n'],
    ['x = [1, ,];\n', 'x = [1, ];\n'],
  ];
  for (const [before, after] of pairs) {
    assert.equal(
      change(t, `f = () => {\n${before}};\n`, `f = () => {\n${after}};\n`).parts.length,
      1,
    );
  }
  assert.equal(signature(scan('[a,]', false) ?? []), signature(scan('[a]', false) ?? []));
});

// The trees that hold the TypeScript of phaseproof's own tools.
const TYPESCRIPT = fileURLToPath(new URL('../tooling/node_modules/typescript', import.meta.url));

const withTypeScript = (root: string): string => {
  put(root, '.gitignore', 'node_modules/\n');
  put(root, 'node_modules/.keep', '');
  symlinkSync(TYPESCRIPT, join(root, 'node_modules/typescript'), 'junction');
  return root;
};

const TYPED = 'type N = number;\nexport const a = (x: N): N => x;\nconst keep = 0;\n';
const RETYPED = TYPED.replace('type N = number;', 'type N = number | bigint;');

test('a change of types alone is skipped, with the TypeScript of the project', (t) => {
  const root = withTypeScript(repository(t, { 'src/a.ts': TYPED }, { 'src/a.ts': RETYPED }));
  const split = readSplit(root, 'HEAD', []);
  assert.deepEqual(onlyFile(split).parts, []);
  assert.equal(split.hasUncheckedTypes, false);
});

test('with the TypeScript of the project, enums and decorators are answered too', (t) => {
  const root = withTypeScript(repository(t, {}, {}));
  const convert = converterFor(root, root);
  const gives = (source: string): string => {
    const found = convert('a.ts', source);
    return found.state === 'ok' ? signature(scan(found.code, false) ?? []) : found.state;
  };
  assert.equal(gives('enum E { a }\ntype T = 1;'), gives('enum E { a }\ntype T = 2;'));
  assert.notEqual(
    gives('@d class A { constructor(private x: B) {} }'),
    gives('@d class A { constructor(private x: C) {} }'),
  );
  assert.equal(gives('const a = ;'), 'broken');
});

test('what gives no output as ES modules is compared as CommonJS', (t) => {
  const root = withTypeScript(repository(t, {}, {}));
  const pairs = [
    ['a.ts', 'export = 1;', 'export = 2;'],
    ['a.ts', "import x = require('./a');\nx();", "import x = require('./b');\nx();"],
    ['a.cts', 'const a: number = 1;', 'const a: number = 2;'],
  ] as const;
  for (const [path, one, other] of pairs) {
    const convert = converterFor(root, root);
    const [left, right] = [convert(path, one), convert(path, other)];
    assert.equal(left.state, 'ok', one);
    assert.equal(right.state, 'ok', other);
    assert.notDeepEqual(left, right, one);
  }
});

test('no TypeScript above the top of the repository is loaded', (t) => {
  const outer = tempProject(t);
  put(
    outer,
    'node_modules/typescript/index.js',
    "exports.transpileModule = () => ({ outputText: 'OUTSIDE', diagnostics: [] });",
  );
  put(outer, 'node_modules/typescript/package.json', '{}');
  put(outer, 'repo/src/a.ts', '');
  symlinkSync(join(outer, 'repo'), join(outer, 'link'), 'junction');
  for (const top of ['repo', 'link']) {
    const found = converterFor(join(outer, top), join(outer, 'repo'))('src/a.ts', 'const a = 1');
    assert.notDeepEqual(found, { state: 'ok', code: 'OUTSIDE' }, top);
  }
});

test('without it, Node answers where it can, and else a change of types is listed', (t) => {
  const strip = nodeStrip();
  assert.deepEqual(byNode(null, 'a.ts', 'let a: 1'), { state: 'unknown' });
  assert.deepEqual(byNode(strip, 'a.tsx', 'const a = 1'), { state: 'unknown' });
  if (!strip) return;
  assert.equal(byNode(strip, 'a.ts', 'const a: number = 1').state, 'ok');
  assert.equal(byNode(strip, 'a.ts', 'const a = ;').state, 'broken');
  // Broken in a way the scanner cannot read either is still broken, and not a change of types.
  assert.equal(byNode(strip, 'a.ts', 'f(').state, 'broken');
  assert.equal(byNode(strip, 'a.ts', 'enum E { a }').state, 'unknown');
  assert.equal(byNode(strip, 'a.ts', 'class A { @d() x: B }').state, 'unknown');
  const checked = splitOf(t, { 'src/a.ts': TYPED }, { 'src/a.ts': RETYPED });
  assert.deepEqual(onlyFile(checked).parts, []);
  const withEnum = 'enum E { a }\n';
  const split = splitOf(
    t,
    { 'src/a.ts': `${withEnum}${TYPED}` },
    { 'src/a.ts': `${withEnum}${RETYPED}` },
  );
  assert.equal(onlyFile(split).parts.length, 1);
  assert.equal(split.hasUncheckedTypes, true);
});

test('a converter that cannot answer leaves the part to be tried', () => {
  const unknown: Convert = () => ({ state: 'unknown' });
  const versions = { path: 'a.ts', base: 'a(1 as 1)', current: 'a(1 as 2)' };
  const part: Part = {
    line: 1,
    endLine: 1,
    start: 0,
    end: 9,
    replacement: 'a(1 as 1)',
    kind: 'lines',
  };
  assert.equal(judgeWith(versions, unknown)(part), 'tried-untyped');
});

test('a declaration file has no part', (t) => {
  const file = change(t, 'export type A = 1;\n', 'export type A = 2;\n', 'src/a.d.ts');
  assert.deepEqual(file.parts, []);
});

// What the two rules do with a change: the reason it is left out, or `tried`.
const fate = (t: TestContext, before: string, after: string, path = 'src/a.js'): string => {
  const { parts, leftOut } = change(t, before, after, path);
  assert.equal(parts.length + leftOut.length, 1, `${before} -> ${after}`);
  return leftOut[0]?.why ?? 'tried';
};

const USE = '\nexport const use = () => 1;\n';

test('a change of imports alone is left out when every name stays what it was', (t) => {
  const left: readonly (readonly [before: string, after: string])[] = [
    ['', "import { a } from './a.js';\n"],
    ["import { a } from './a.js';\n", "import { a, b } from './a.js';\n"],
    ["import { a } from './a.js';\n", "import { b } from './a.js';\n"],
    ["import d from './a.js';\n", "import { default as d } from './a.js';\n"],
    [
      "import { a, b } from './a.js';\n",
      "import {\n  b,\n} from './a.js';\nimport { a } from './a.js';\n",
    ],
    ["import * as n from './a.js';\n", "import n2 from './b.js';\n"],
  ];
  for (const [before, after] of left) {
    assert.equal(fate(t, `${before}${USE}`, `${after}${USE}`), 'imports', after);
  }
});

test('an import that gives a name something else, or runs a file, is tried', (t) => {
  const tried: readonly (readonly [before: string, after: string])[] = [
    ["import { a } from './a.js';\n", "import { a } from './b.js';\n"],
    ["import { low as fee } from './a.js';\n", "import { high as fee } from './a.js';\n"],
    ["import d from './a.js';\n", "import { d } from './a.js';\n"],
    ["import * as n from './a.js';\n", "import n from './a.js';\n"],
    ['', "import './a.js';\n"],
    ["import {} from './a.js';\n", ''],
    ['', "const a = require('./a.js');\n"],
    ['', "const a = await import('./a.js');\n"],
    [
      "import a from './a.json' with { type: 'json' };\n",
      "import a from './a.json' with { type: 'text' };\n",
    ],
  ];
  for (const [before, after] of tried) {
    assert.equal(fate(t, `${before}${USE}`, `${after}${USE}`), 'tried', after || before);
  }
});

const cut = (t: TestContext, removed: string, kept = 'export const z = 1;\n'): string =>
  fate(t, `${kept}${removed}`, kept, 'src/a.ts');

test('code that nothing uses may go without a trace', (t) => {
  const left = [
    '\nfunction old(price) {\n  return price - 1;\n}\n',
    'async function old() {\n  await x();\n}\n',
    "const OLD = { a: [1, 'b'], c: -2 };\n",
    'const old = () => later(1);\n',
    'const old: Map<string, () => void> = { a: () => run() };\n',
  ];
  for (const removed of left) assert.equal(cut(t, removed), 'unused', removed);
  const member = (removed: string): string =>
    fate(
      t,
      `export class A {\n${removed}  run() {}\n}\n`,
      'export class A {\n  run() {}\n}\n',
      'src/a.ts',
    );
  assert.equal(member('  private old() {\n    return 1;\n  }\n'), 'unused');
  assert.equal(member('  #old = 1;\n'), 'unused');
  assert.equal(member('  private static readonly old: number = 2;\n'), 'unused');
});

test('what is used, exported, decorated or runs something is tried', (t) => {
  const tried = [
    'export function old() {}\n',
    'export const OLD = 1;\n',
    'const old = setInterval(tick, 5);\n',
    'const old = new Map();\n',
    'const old = tag`x`;\n',
    'let old = 1;\n',
    'const a = 1, old = 2;\n',
    'start();\n',
    'function old() {}\nstart();\n',
    'const { old } = x;\n',
  ];
  for (const removed of tried) assert.equal(cut(t, removed), 'tried', removed);
  const used = 'export const z = 1;\nglobalThis["old"]?.();\n';
  assert.equal(cut(t, 'function old() {}\n', used), 'tried');
  const handed = 'function old() {}\nexport { old };\n';
  assert.equal(fate(t, handed, 'export const z = 1;\n'), 'tried');
  assert.equal(fate(t, 'function old() {}\nmodule.exports.a = old;\na();\n', 'a();\n'), 'tried');
  const member = (removed: string): string =>
    fate(t, `class A {\n${removed}  run() {}\n}\n`, 'class A {\n  run() {}\n}\n', 'src/a.ts');
  assert.equal(member('  old() {}\n'), 'tried');
  assert.equal(member('  @Cron()\n  private old() {}\n'), 'tried');
  assert.equal(member('  private old = setInterval(tick, 5);\n'), 'tried');
  assert.equal(member('  private constructor() {}\n'), 'tried');
});

test('new, renamed and deleted files, and what is not looked at', (t) => {
  const long = Array.from({ length: 30 }, (_, at) => `export const v${at} = ${at};\n`).join('');
  const root = repository(
    t,
    { 'src/gone.js': 'export const a = 1;\n', 'src/old.js': long, 'data.json': '{}\n' },
    {},
  );
  rmSync(join(root, 'src/gone.js'));
  git(root, 'mv', 'src/old.js', 'src/moved.js');
  write(root, {
    'src/moved.js': long.replace('v7 = 7', 'v7 = 70'),
    'src/new.js': 'export function a() {\n  return 1;\n}\n',
    'src/empty.js': '',
    'data.json': '[]\n',
    'src/style.css': 'a {}\n',
    'src/huge.js': `const a = '${'x'.repeat(5000)}';\n`,
    'src/latin.js': Buffer.from([0x2f, 0x2f, 0xe9, 0x0a]),
    'tests/a.test.js': 'x();\n',
    'src/a.test.ts': 'x();\n',
    'docs/a.js': 'x();\n',
    'yarn.lock': 'x\n',
    '.gitattributes': 'built.js linguist-generated\n',
    'built.js': 'x();\n',
  });
  const split = readSplit(root, 'HEAD', ['docs/']);
  assert.deepEqual(split.files.map(({ path, from, kind }) => [path, from, kind]).sort(), [
    ['src/empty.js', null, 'new'],
    ['src/moved.js', 'src/old.js', 'moved'],
    ['src/new.js', null, 'new'],
  ]);
  assert.deepEqual(split.deleted, [{ path: 'src/gone.js', base: 'export const a = 1;\n' }]);
  // data.json, style.css, huge.js, latin.js and .gitattributes
  assert.equal(split.notLooked, 5);
  const moved = split.files.find(({ path }) => path === 'src/moved.js');
  assert.deepEqual(
    moved?.parts.map(({ line, replacement }) => [line, replacement]),
    [[8, 'export const v7 = 7;\n']],
  );
  const fresh = split.files.find(({ path }) => path === 'src/new.js');
  assert.deepEqual(
    fresh?.parts.map(({ kind, line }) => [kind, line]),
    [['emptied', 1]],
  );
});

test('a project below the top of its repository is read from its own folder', (t) => {
  const root = repository(t, { 'app/src/a.js': 'a(1);\n', 'b.js': 'b(1);\n' }, {});
  write(root, { 'app/src/a.js': 'a(2);\n', 'app/src/n.js': 'n();\n', 'b.js': 'b(2);\n' });
  const split = readSplit(join(root, 'app'), 'HEAD', []);
  assert.deepEqual(split.files.map(({ path, base }) => [path, base]).sort(), [
    ['src/a.js', 'a(1);\n'],
    ['src/n.js', ''],
  ]);
});

const BOM = '\ufeff';
// Before and after, for each trait a file can have.
const TRAITS: Readonly<Record<string, readonly [before: string, after: string]>> = {
  'windows line ends': [
    'const a = 1;\r\n\r\nuse(a);\r\n',
    'const a = 2;\r\n\r\nuse(a);\r\nfunction b() {\r\n  return a;\r\n}\r\n',
  ],
  'no newline at the end': ['a(1);\nb(2);', 'a(1);\nb(3);'],
  'a newline taken from the end': ['a(1);\nb(2);\n', 'a(1);\nb(2);'],
  'a byte order mark': [`${BOM}a(1);\nb();\n`, `${BOM}a(2);\nb();\nc();\n`],
  'text that is not ASCII': ["say('héllo 🎉');\nx();\n", "say('नमस्ते 🎉');\nx();\ny('é');\n"],
  'lines that were only taken out': ['a();\nb();\nc();\n', 'a();\nc();\n'],
};

// With no function split off, undoing every part has to give the file as it was, to the byte.
const assertUndoes = (root: string, path: string, trait: string): void => {
  const file = readSplit(root, 'HEAD', []).files.find((each) => each.path === path);
  assert.ok(file, trait);
  const { base, current } = file;
  const hunks = readDiff(root, 'HEAD').hunks.get(path) ?? [];
  const parts = partsOf({ base, current, hunks, functions: [] });
  assert.ok(parts.length > 0, trait);
  put(root, 'undone', undo(current, parts));
  const before = base === '' ? '' : git(root, 'cat-file', 'blob', `HEAD:${file.from ?? path}`);
  assert.equal(base.trim(), before.trim(), trait);
  assert.deepEqual(readFileSync(join(root, 'undone')), Buffer.from(base), trait);
};

test('undoing every part gives the original bytes', (t) => {
  for (const [trait, [before, after]] of Object.entries(TRAITS)) {
    const root = repository(t, { 'src/a.js': before }, { 'src/a.js': after });
    assert.equal(readSplit(root, 'HEAD', []).files[0]?.base, before, trait);
    assertUndoes(root, 'src/a.js', trait);
  }
});

test('a new file and a renamed one are undone to the byte', (t) => {
  const long = Array.from({ length: 30 }, (_, at) => `export const v${at} = ${at};\r\n`).join('');
  const root = repository(t, { 'src/old.js': long }, {});
  git(root, 'mv', 'src/old.js', 'src/moved.js');
  write(root, {
    'src/moved.js': long.replace('v7 = 7', 'v7 = 70'),
    'src/new.js': `${BOM}a();\r\nb('é');`,
  });
  git(root, 'add', '.');
  assertUndoes(root, 'src/moved.js', 'renamed');
  assertUndoes(root, 'src/new.js', 'new');
});

test('a last line that only got its newline is not part of what was added', (t) => {
  const file = change(t, 'a(1);', 'a(1);\nfunction b() {\n  c();\n}\n');
  assert.deepEqual(
    file.parts.map(({ kind, line }) => [kind, line]),
    [['emptied', 2]],
  );
});

test('where git keeps LF and the disk has CRLF, the lines put back have CRLF', (t) => {
  const root = repository(t, { 'src/a.js': 'a(1);\nb();\n' }, {});
  git(root, 'config', 'core.autocrlf', 'true');
  put(root, 'src/a.js', 'a(2);\r\nb();\r\n');
  const file = onlyFile(readSplit(root, 'HEAD', []));
  assert.equal(undo(file.current, file.parts), 'a(1);\r\nb();\r\n');
});

test('a patch gives where each block was and is', () => {
  const patch =
    'diff --git b/a.js b/a.js\n--- b/a.js\n+++ b/a.js\n@@ -2 +2,3 @@\n-x\n+y\n@@ -9,2 +10,0 @@ f\n';
  assert.deepEqual(hunksByPath(patch).get('a.js'), [
    { oldAt: 2, oldCount: 1, at: 2, count: 3 },
    { oldAt: 9, oldCount: 2, at: 10, count: 0 },
  ]);
});

test('parts are shown by their own text', (t) => {
  const file = change(t, 'a(1);\n', 'a(2);\n');
  assert.deepEqual(
    file.parts.map((part) => shown(file, part)),
    ['a(2);'],
  );
});

// Section 3: running and judging.

const recorded = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`fixtures/unnoticed/${name}.txt`, import.meta.url)), 'utf8');

const failed = (name: string): Run => ({ code: 1, isLate: false, output: recorded(name) });

// The change of a guard: nothing is added to or taken from the declarations or the exports.
const noticedUnless = (name: string, names: readonly string[] = []): string => {
  const noise = new Set(
    ['vitest-ok', 'jest-ok', 'node-ok', 'spec-ok'].flatMap((ok) => linesOf(recorded(ok))),
  );
  const run = failed(name);
  if (hasPassed(run, noise)) return 'passed';
  return failureOf(run.output, noise, new Set(names))?.kind ?? 'noticed';
};

test('each recorded output of a runner is judged for what it says', () => {
  const expected: Readonly<Record<string, string>> = {
    'vitest-fail': 'noticed',
    'vitest-export': 'noticed',
    'vitest-missing': 'load',
    'vitest-syntax': 'load',
    'vitest-reference': 'name',
    'vitest-typecheck': 'load',
    tsc: 'load',
    'esbuild-failed': 'load',
    'jest-fail': 'noticed',
    'jest-missing': 'load',
    'jest-syntax': 'load',
    'jest-reference': 'name',
    'jest-notfunction': 'noticed',
    'node-fail': 'noticed',
    'node-script': 'noticed',
    'node-missing': 'load',
    'node-export': 'load',
    'node-reference': 'name',
    'node-notfunction': 'noticed',
    'spec-fail': 'noticed',
    'spec-export': 'load',
    'spec-reference': 'name',
    'spec-notfunction': 'noticed',
  };
  for (const [name, kind] of Object.entries(expected)) {
    assert.equal(noticedUnless(name), kind, name);
  }
});

test('"is not a function" counts only for a name the change declares', () => {
  for (const name of ['jest-notfunction', 'node-notfunction', 'spec-notfunction']) {
    assert.equal(noticedUnless(name, ['fee']), 'name', name);
  }
  assert.equal(noticedUnless('vitest-export', ['fee']), 'name');
  assert.equal(noticedUnless('vitest-export', ['total']), 'noticed');
});

test('a run that fails only for a coverage limit has passed, and one with a failed test not', () => {
  const runners = ['jest', 'node', 'spec', 'vitest'];
  for (const runner of runners) {
    assert.equal(hasPassed(failed(`${runner}-coverage`), new Set()), true, runner);
    assert.equal(hasPassed(failed(`${runner}-coverage-fail`), new Set()), false, runner);
  }
  // The line Vitest prints, after runs that name no failed test and yet did not pass.
  const line = 'ERROR: Coverage for lines (50%) does not meet global threshold (100%)\n';
  const crashed = { ...failed('node-script'), output: recorded('node-script') + line };
  assert.equal(hasPassed(crashed, new Set()), false);
  const unloaded = { ...failed('vitest-missing'), output: recorded('vitest-missing') + line };
  assert.equal(hasPassed(unloaded, new Set()), false);
  assert.equal(hasPassed({ code: 0, isLate: true, output: '' }, new Set()), false);
});

test('a line that the runs with nothing undone printed does not count', () => {
  const error = 'TypeError: fee is not a function (12 ms)';
  const noise = new Set(linesOf('TypeError: fee is not a function (7 ms)'));
  assert.equal(failureOf(error, noise, new Set(['fee'])), null);
  assert.equal(failureOf(error, new Set(), new Set(['fee']))?.kind, 'name');
  const json = 'SyntaxError: Unexpected token x in JSON at position 1';
  assert.equal(failureOf(json, new Set(), new Set()), null);
});

test('skipped tests are seen in the output of each runner', () => {
  for (const name of ['vitest-ok', 'jest-ok', 'node-ok', 'spec-ok']) {
    assert.equal(hasSkippedTests(recorded(name)), true, name);
  }
  assert.equal(hasSkippedTests(recorded('jest-fail')), false);
  assert.equal(hasSkippedTests('# skipped 0'), false);
});

const fileBetween = (t: TestContext, before: string, after: string, path = 'src/a.js') => {
  const split = splitOf(t, { [path]: before }, { [path]: after });
  return { split, file: onlyFile(split) };
};

// What the checks of names and exports say about each part, when its test fails in `output`.
const answers = (split: Split, output: string): readonly string[] => {
  const change = {
    names: changedNames(split.files, split.deleted),
    missing: missingIn(split.files, split.deleted),
  };
  return split.files.flatMap((file) =>
    file.parts.map((part) => {
      const run = { code: 1, isLate: false, output };
      const answer = judgeRun(run, change, { file, part, noise: new Set() });
      return answer.result === 'inconclusive' ? answer.why.kind : answer.result;
    }),
  );
};

const ASSERTION = 'AssertionError: expected 1 to be 2';

test('a ReferenceError about a name that another function declares is inconclusive', (t) => {
  const { split } = fileBetween(
    t,
    'const net = (a) => a;\n\nexport const total = (a) => net(a);\n',
    'const net = (a) => a;\n\nexport const total = (a) => net(a) + 1;\n',
  );
  assert.deepEqual(answers(split, 'ReferenceError: net is not defined'), ['name']);
});

test('a renamed method is a name the change takes away and adds', (t) => {
  const { split } = fileBetween(
    t,
    'export class Till {\n  sum() {\n    return 1;\n  }\n}\n',
    'export class Till {\n  total() {\n    return 1;\n  }\n}\n',
  );
  for (const name of ['sum', 'total']) {
    assert.deepEqual(answers(split, `TypeError: till.${name} is not a function`), ['name'], name);
  }
  assert.deepEqual(answers(split, 'TypeError: till.other is not a function'), ['noticed']);
});

test('putting back an import counts when another file was deleted, and not a new one', (t) => {
  const before = {
    'src/a.js': "import { fee } from './old.js';\nexport const total = () => fee();\n",
    'src/old.js': 'export const fee = () => 1;\n',
  };
  const root = repository(t, before, {
    'src/a.js': "import { fee } from './new.js';\nexport const total = () => fee() + 1;\n",
    'src/new.js': 'export const fee = () => 1;\n',
  });
  const added = readSplit(root, 'HEAD', []);
  assert.ok(answers(added, ASSERTION).every((result) => result === 'noticed'));
  git(root, 'rm', '-q', 'src/old.js');
  const deleted = readSplit(root, 'HEAD', []);
  assert.ok(answers(deleted, ASSERTION).includes('export-other'));
});

test('an exported type is not on the list of what a file exports', () => {
  const types =
    "export type A = 1;\nexport interface B {}\nexport type { C } from './c';\n" +
    'export { type D };\nexport declare const e: number;\n';
  assert.deepEqual([...(exportsOf('a.ts', types) ?? [])], []);
});

test('names given to `module.exports` count, also when it is filled line by line', () => {
  const names = (source: string): readonly string[] =>
    [...(exportsOf('a.js', source) ?? [])].sort();
  const object = ['form object', 'name a', 'name b'];
  assert.deepEqual(names('const api = { a: 1, b };\nmodule.exports = api;\n'), object);
  assert.deepEqual(
    names('const api = {};\napi.a = 1;\napi.b = 2;\nmodule.exports = api;\n'),
    object,
  );
  assert.deepEqual(names('module.exports = { a, b() {} };\n'), object);
  assert.deepEqual(names("export * from './x';\nexport * as y from './x';\n"), [
    'all of ./x',
    'name y',
  ]);
  assert.deepEqual(names('export default class Till {}\nexport async function* a() {}\n'), [
    'name a',
    'name default',
  ]);
  assert.deepEqual(names('export = { a: 1, b: 2 };\n'), object);
});

test('another word inside a function in `module.exports = { ... }` takes nothing off', (t) => {
  const source = (word: string): string =>
    `module.exports = {\n  total(a) {\n    return a.${word};\n  },\n};\n`;
  const { split } = fileBetween(t, source('price'), source('cost'));
  assert.deepEqual(answers(split, ASSERTION), ['noticed']);
});

test('a test command is split into steps, and npm scripts are followed', () => {
  const scripts: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    '': {
      test: 'npm run unit -- --silent',
      posttest: 'eslint .',
      pretest: 'node tools/build.js',
      unit: 'CI=1 npx --no-install vitest run',
      slow: 'prettier --check . && node --test',
      loop: 'npm run loop',
    },
    web: { test: 'jest' },
  };
  const of = (command: string) => stepsIn(command, (folder) => scripts[folder] ?? {});
  assert.deepEqual(of('npm test'), {
    checkers: ['eslint'],
    unreadable: ['node tools/build.js', 'eslint .'],
  });
  assert.deepEqual(of('npm run slow'), {
    checkers: ['prettier'],
    unreadable: ['prettier --check .'],
  });
  assert.deepEqual(of('cd web && npm test'), { checkers: [], unreadable: [] });
  assert.deepEqual(of('npm run loop'), { checkers: [], unreadable: [] });
  assert.deepEqual(of('node test/all.test.js && tsc -p . && c8 --lines 90 node --test'), {
    checkers: ['tsc'],
    unreadable: [],
  });
  assert.deepEqual(of('npm run gone').unreadable, ['npm run gone']);
});

test('the warnings are for the command named, and a linter in `--then` alone is found', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"scripts":{"test":"node --test","full":"eslint . && npm test"}}');
  assert.equal(testCommandOf(root, null), 'npm test');
  assert.equal(testCommandOf(root, 'jest'), 'jest');
  assert.deepEqual(warningsFor(root, 'npm test').checkers, []);
  assert.deepEqual(warningsFor(root, 'npm run full').checkers, ['eslint']);
  assert.equal(testCommandOf(tempProject(t), null), null);
});

// A bench that runs nothing: it notes what it was asked, and time passes only as it is told.
type Asked = { readonly command: string; readonly changed: readonly string[] };

const fakeBench = (exit: (asked: Asked, count: number) => number, msPerRun = 1) => {
  const asked: Asked[] = [];
  const said: string[] = [];
  const clock: number[] = [0];
  const bench: Bench = {
    run: async (command, versions) => {
      const one = { command, changed: [...versions.values()] };
      asked.push(one);
      clock.push((clock.pop() ?? 0) + msPerRun);
      return { code: exit(one, asked.length), isLate: false, output: '' };
    },
    breaksSyntax: async () => false,
    now: () => clock[0] ?? 0,
    say: (what) => void said.push(what),
  };
  return { bench, asked, said };
};

const LIMITS = { firstMs: 100, leastMs: 50, deadline: 1000 };
const OLD = 'export const a = 1;\n\nexport const b = 1;\n';
const NEW = 'export const a = 2;\n\nexport const b = 2;\n';

const twoParts = (t: TestContext) => ({
  ...splitOf(t, { 'src/a.js': OLD }, { 'src/a.js': NEW }),
  test: 'quick',
  then: 'full',
});

const kindOfRun = ({ changed }: Asked): string => {
  const [text] = changed;
  if (text === undefined) return 'first';
  if (text.startsWith(')]}')) return 'broken';
  const undone = [...text.matchAll(/= 1/g)].length;
  return undone === 2 ? 'all' : 'part';
};

const results = (look: Awaited<ReturnType<typeof lookAt>>): readonly string[] => {
  assert.ok(!('reason' in look));
  return look.tried.map(
    ({ answer, isQuickOnly }) => `${answer.result}${isQuickOnly ? ', quick only' : ''}`,
  );
};

test('the runs come in the order of the scope, and the second look takes only what is left', async (t) => {
  // The quick command notices the broken file, everything at once, and the first part.
  const quick = (asked: Asked): number =>
    ['broken', 'all'].includes(kindOfRun(asked)) ||
    asked.changed[0]?.startsWith('export const a = 1')
      ? 1
      : 0;
  const { bench, asked, said } = fakeBench((one) => (one.command === 'quick' ? quick(one) : 0));
  const look = await lookAt(bench, LIMITS, twoParts(t));
  assert.deepEqual(
    asked.map((one) => `${one.command} ${kindOfRun(one)}`),
    [
      'quick first',
      'quick first',
      'quick broken',
      'quick all',
      'quick part',
      'quick part',
      'full first',
      'full first',
      'full part',
    ],
  );
  assert.deepEqual(results(look), ['noticed', 'unnoticed']);
  assert.ok(said.includes('undoing part 2 of 2'), said.join('\n'));
});

test('when the tests pass with all of it undone, no part is tried alone', async (t) => {
  const { bench, asked } = fakeBench((one) => (kindOfRun(one) === 'broken' ? 1 : 0));
  const look = await lookAt(bench, LIMITS, twoParts(t));
  assert.deepEqual(results(look), ['unnoticed', 'unnoticed']);
  assert.equal(asked.filter((one) => kindOfRun(one) === 'part').length, 0);
  assert.ok(!('reason' in look));
  assert.equal(look.nothingNoticed, 'any');
});

test('a second command that does not pass leaves the first answers', async (t) => {
  const { bench } = fakeBench((one) =>
    one.command === 'full' || kindOfRun(one) === 'broken' ? 1 : 0,
  );
  const look = await lookAt(bench, LIMITS, twoParts(t));
  assert.ok(!('reason' in look));
  assert.deepEqual(look.second, { state: 'failed', reason: 'tests-fail' });
  assert.deepEqual(results(look), ['unnoticed', 'unnoticed']);
  assert.equal(look.nothingNoticed, null);
});

test('what the time limit cuts off is not tried, or seen by the quick tests only', async (t) => {
  const passAll = (one: Asked): number => (['broken', 'all'].includes(kindOfRun(one)) ? 1 : 0);
  // Two first runs, the broken file, all at once, one part: the deadline comes before the second.
  const short = fakeBench(passAll, 10);
  const cut = await lookAt(short.bench, { ...LIMITS, deadline: 50 }, twoParts(t));
  assert.deepEqual(results(cut), ['unnoticed, quick only', 'not-tried']);
  assert.ok(!('reason' in cut));
  assert.deepEqual(cut.second, { state: 'skipped-time' });

  const over = fakeBench(passAll, 10);
  const none = await lookAt(over.bench, { ...LIMITS, deadline: 5 }, twoParts(t));
  assert.deepEqual(results(none), ['not-tried', 'not-tried']);
  assert.ok(!('reason' in none));
  assert.equal(none.isOverBeforeAny, true);
  assert.equal(over.asked.length, 2, 'the two first runs are not cut off');
});

const project = (t: TestContext, files: Files, changed: Files): string =>
  repository(t, files, changed);

const lookAtProject = (root: string, extra: Partial<Options> = {}) =>
  runUnnoticed({
    ...readSplit(root, 'HEAD', []),
    top: root,
    root,
    test: 'node test.js',
    then: null,
    setup: null,
    minutes: 10,
    say: () => {},
    ...extra,
  });

const SOURCE = 'exports.fee = () => 1;\n';
const TESTING = "require('node:assert').equal(require('./a.js').fee(), 2);\n";

// Its own temporary folder, so that whatever stays in it was left by the run.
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

test('the copy holds what git tracks and does not ignore, and is gone afterwards', async (t) => {
  // Each run checks what it sees, and then the test of the project itself.
  const checks = `const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');
assert.equal(process.env.CI, '1');
assert.equal(process.env.NODE_TEST_CONTEXT, undefined);
assert.equal(process.env.TMPDIR, path.join(__dirname, '..', 't'));
assert.equal(fs.existsSync('.env') || fs.existsSync('.git'), false);
assert.equal(fs.existsSync('new.txt') && fs.existsSync('sub/tracked.txt'), true);
fs.writeFileSync(path.join(process.env.TMPDIR, 'cache'), 'x');
fs.writeFileSync('left-behind', 'x');
${TESTING}`;
  const root = project(
    t,
    { '.gitignore': '.env\n', 'a.js': SOURCE, 'test.js': checks, 'sub/tracked.txt': 'x\n' },
    { 'a.js': SOURCE.replace('1', '2'), '.env': 'SECRET=1\n', 'new.txt': 'n\n' },
  );
  const temp = ownTemp(t);
  const outcome = await lookAtProject(root);
  assert.ok(outcome.state === 'ran', JSON.stringify(outcome));
  assert.deepEqual(
    outcome.tried.map(({ answer }) => answer.result),
    ['noticed'],
  );
  assert.deepEqual(readdirSync(temp), []);
  assert.equal(existsSync(join(root, 'left-behind')), false);
  assert.equal(readFileSync(join(root, 'a.js'), 'utf8'), SOURCE.replace('1', '2'));
});

test('a project below the top of its repository runs in the same folder of the copy', async (t) => {
  const root = project(
    t,
    {
      'shared.js': 'exports.base = 1;\n',
      'app/a.js': "exports.fee = () => require('../shared.js').base;\n",
      'app/test.js': TESTING,
    },
    { 'app/a.js': "exports.fee = () => require('../shared.js').base + 1;\n" },
  );
  const app = join(root, 'app');
  const outcome = await runUnnoticed({
    ...readSplit(app, 'HEAD', []),
    top: root,
    root: app,
    test: 'node test.js',
    then: null,
    setup: null,
    minutes: 10,
    say: () => {},
  });
  assert.ok(outcome.state === 'ran', JSON.stringify(outcome));
  assert.deepEqual(
    outcome.tried.map(({ answer }) => answer.result),
    ['noticed'],
  );
});

test('a refusal shows the end of the run, and removes the copy', async (t) => {
  const root = project(t, { 'a.js': SOURCE, 'test.js': TESTING }, { 'a.js': `${SOURCE}\n;0;\n` });
  const temp = ownTemp(t);
  const outcome = await lookAtProject(root);
  assert.ok(outcome.state === 'refused', JSON.stringify(outcome));
  assert.equal(outcome.reason, 'tests-fail');
  assert.match(outcome.tail, /AssertionError/);
  assert.deepEqual(readdirSync(temp), []);
});

const ENDLESS = 'node -e "setInterval(() => {}, 1000)"';

test('a first run or a `--setup` that does not end is stopped and refused', async (t) => {
  const root = project(t, { 'a.js': SOURCE, 'test.js': TESTING }, { 'a.js': `${SOURCE};0;\n` });
  const late = await lookAtProject(root, { test: ENDLESS, firstLimitMs: 1500 });
  assert.ok(late.state === 'refused', JSON.stringify(late));
  assert.equal(late.reason, 'tests-late');
  const setup = await lookAtProject(root, { setup: ENDLESS, firstLimitMs: 1500 });
  assert.ok(setup.state === 'refused', JSON.stringify(setup));
  assert.equal(setup.reason, 'setup-late');
  const broken = await lookAtProject(root, { setup: 'node -e "process.exit(3)"' });
  assert.ok(broken.state === 'refused' && broken.reason === 'setup-fails');
});

test('a syntax error is found by Node for JavaScript, and by TypeScript for the rest', async (t) => {
  const root = project(
    t,
    {
      'a.mjs': 'export const a = 1;\n',
      'a.cjs': 'exports.a = 1;\n',
      'a.js': 'export const a = 1;\n',
      'bad.js': 'const a = <p/>;\n',
    },
    {},
  );
  const files = ['a.mjs', 'a.cjs', 'a.js', 'bad.js'].map((path) => ({
    path,
    current: readFileSync(join(root, path), 'utf8'),
  }));
  const copy = makeCopy(root, []);
  t.after(copy.remove);
  const typescript: Convert = (_, source) =>
    source.includes('(;') ? { state: 'broken' } : { state: 'ok', code: source };
  const bench = benchIn({
    copy,
    below: '',
    env: process.env,
    files: files.map((file) => ({
      ...file,
      from: null,
      kind: 'changed',
      base: '',
      parts: [],
      leftOut: [],
    })),
    convert: typescript,
    signal: new AbortController().signal,
    say: () => {},
  });
  for (const path of ['a.mjs', 'a.cjs', 'a.js']) {
    assert.equal(await bench.breaksSyntax(path, 'const a = (;\n'), true, path);
    assert.equal(await bench.breaksSyntax(path, 'const a = 1;\n'), false, path);
    assert.equal(
      readFileSync(join(copy.folder, path), 'utf8'),
      readFileSync(join(root, path), 'utf8'),
      'the file is put back',
    );
  }
  // With no `"type"`, Node's own check of a `.js` file stops at `export` and finds nothing.
  assert.equal(await bench.breaksSyntax('a.js', 'export const a = 1;\nconst b = (;\n'), true);
  assert.equal(await bench.breaksSyntax('a.js', 'import x from "y";\nif (x) {\n'), true);
  assert.equal(await bench.breaksSyntax('bad.js', 'const a = (;\n'), false, 'left to the tests');
  assert.equal(await bench.breaksSyntax('a.tsx', 'const a = (;\n'), true);
});

test('each write of a file in the copy has a later time than any before', async (t) => {
  const root = project(t, { 'a.js': SOURCE }, {});
  const copy = makeCopy(root, []);
  t.after(copy.remove);
  const times = ['1', '2', '3'].map((text) => {
    copy.write('a.js', text);
    return statSync(join(copy.folder, 'a.js')).mtimeMs;
  });
  const gaps = times.slice(1).map((time, at) => time - (times[at] ?? 0));
  assert.ok(
    gaps.every((gap) => gap >= 1000),
    times.join(' '),
  );
  // A build step compares these with the times of what it built in earlier runs.
  const later = Date.now() + 60_000;
  t.mock.method(Date, 'now', () => later);
  copy.write('a.js', '4');
  assert.ok(statSync(join(copy.folder, 'a.js')).mtimeMs >= later - 1);
});

const installed = (root: string): string => {
  put(root, 'node_modules/.bin/run', '#!/bin/sh\n');
  put(root, 'node_modules/.vite/cache', 'old');
  put(root, 'node_modules/.package-lock.json', '{}');
  put(root, 'node_modules/one/index.js', 'one');
  put(root, 'node_modules/@two/three/index.js', 'three');
  return join(root, 'node_modules');
};

test('`node_modules` is a folder of links where it is not cloned, without caches', async (t) => {
  const source = installed(tempProject(t));
  const to = join(tempProject(t), 'node_modules');
  await bringModules(source, to, 'linux');
  assert.deepEqual(readdirSync(to).sort(), ['.bin', '@two', 'one']);
  for (const name of ['.bin', 'one', '@two/three']) {
    assert.ok(lstatSync(join(to, name)).isSymbolicLink(), name);
  }
  assert.ok(!lstatSync(join(to, '@two')).isSymbolicLink());
  put(to, '.vite/cache', 'new');
  assert.equal(readFileSync(join(source, '.vite/cache'), 'utf8'), 'old');
  rmSync(to, { recursive: true, force: true });
  assert.equal(readFileSync(join(source, 'one/index.js'), 'utf8'), 'one');
});

const isMac = process.platform === 'darwin' ? false : 'clones are made on macOS';

test(
  '`node_modules` is cloned on macOS, also when it is itself a link',
  { skip: isMac },
  async (t) => {
    const source = installed(tempProject(t));
    const root = tempProject(t);
    symlinkSync(source, join(root, 'linked'));
    const to = join(tempProject(t), 'node_modules');
    await bringModules(join(root, 'linked'), to, 'darwin');
    assert.ok(!lstatSync(to).isSymbolicLink());
    put(to, 'one/index.js', 'changed');
    assert.equal(readFileSync(join(source, 'one/index.js'), 'utf8'), 'one');
  },
);

test('each `node_modules` down to where the commands run is brought', (t) => {
  const root = tempProject(t);
  for (const path of ['node_modules/a', 'apps/web/node_modules/b', 'apps/api/node_modules/c']) {
    put(root, path, '');
  }
  assert.deepEqual(modulesOnTheWay(root, 'apps/web'), ['node_modules', 'apps/web/node_modules']);
  assert.deepEqual(modulesOnTheWay(root, ''), ['node_modules']);
});

const noSignals = process.platform === 'win32' ? 'Windows has no signals to send' : false;

// A test command that notes that it runs, and the process it started, and then does not end.
const WAITING = `require('node:fs').writeFileSync(process.env.PP_STARTED, String(process.pid));
setInterval(() => {}, 1000);
`;

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !(error instanceof Error);
  }
};

// Ctrl-C in a terminal signals the whole group, and `kill` the one process.
const SENT = [
  ['SIGINT', 'one'],
  ['SIGINT', 'group'],
  ['SIGHUP', 'one'],
  ['SIGTERM', 'one'],
] as const;

for (const [signal, to] of SENT) {
  test(
    `${signal} to the ${to} while the tests run stops them and removes the copy`,
    { skip: noSignals },
    async (t) => {
      const root = project(t, { 'a.js': SOURCE, 'test.js': WAITING }, { 'a.js': `${SOURCE};0;\n` });
      const temp = tempProject(t);
      const started = join(tempProject(t), 'started');
      const env = { ...process.env, TMPDIR: temp, PP_STARTED: started };
      const run = spawn(process.execPath, [UNNOTICED_CHILD, root, 'node test.js'], {
        env,
        detached: true,
      });
      t.after(() => run.kill('SIGKILL'));
      const out: string[] = [];
      run.stdout.on('data', (chunk) => out.push(String(chunk)));
      const done = new Promise((resolve) => run.on('close', resolve));
      await waitFor(
        () => existsSync(started) && readFileSync(started, 'utf8') !== '',
        60_000,
        'the tests',
      );
      assert.equal(readdirSync(temp).length, 1);
      // A closed terminal takes standard error with it.
      if (signal === 'SIGHUP') run.stderr.destroy();
      if (to === 'group') process.kill(-(run.pid ?? 0), signal);
      else run.kill(signal);
      assert.equal(await done, 0);
      assert.equal(out.join(''), 'stopped');
      assert.deepEqual(readdirSync(temp), []);
      const pid = Number(readFileSync(started, 'utf8'));
      await waitFor(() => !isAlive(pid), 10_000, 'the end of the tests');
    },
  );
}

test('with `--setup` nothing is cloned or linked, and the command runs in the copy', async (t) => {
  const testing = `const assert = require('node:assert');
const fs = require('node:fs');
assert.equal(fs.existsSync('node_modules/mine'), false);
assert.equal(require('dep'), 'installed by setup');
${TESTING}`;
  const root = project(
    t,
    { '.gitignore': 'node_modules\n', 'a.js': SOURCE, 'test.js': testing },
    { 'a.js': SOURCE.replace('1', '2'), 'node_modules/mine/index.js': '' },
  );
  put(
    root,
    '.git/setup.js',
    `const fs = require('node:fs');
fs.mkdirSync('node_modules/dep', { recursive: true });
fs.writeFileSync('node_modules/dep/index.js', "module.exports = 'installed by setup';");
`,
  );
  const outcome = await lookAtProject(root, { setup: `node "${join(root, '.git/setup.js')}"` });
  assert.ok(outcome.state === 'ran', JSON.stringify(outcome));
  assert.equal(existsSync(join(root, 'node_modules/dep')), false);
});

const noLinks = process.platform === 'win32' ? 'Windows asks for a right to make links' : false;

test('a link that git tracks is copied as a link', { skip: noLinks }, (t) => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  put(root, 'real/a.js', 'a');
  symlinkSync('real/a.js', join(root, 'link.js'));
  symlinkSync('real', join(root, 'folder'));
  const copy = makeCopy(root, []);
  t.after(copy.remove);
  assert.equal(readlinkSync(join(copy.folder, 'link.js')), 'real/a.js');
  assert.equal(readlinkSync(join(copy.folder, 'folder')), 'real');
});

test('time over before any part was tried is said also when a file was not loaded', async (t) => {
  const files = { 'src/a.js': OLD, 'src/b.js': OLD };
  const changed = { 'src/a.js': NEW, 'src/b.js': NEW };
  const asked = { ...splitOf(t, files, changed), test: 'quick', then: null };
  // The first file is not read, and the time is over before the second is checked.
  const { bench } = fakeBench(() => 0, 10);
  const look = await lookAt(bench, { ...LIMITS, deadline: 25 }, asked);
  assert.deepEqual(results(look), ['not-loaded', 'not-loaded', 'not-tried', 'not-tried']);
  assert.ok(!('reason' in look));
  assert.equal(look.isOverBeforeAny, true);
});

test('tests that the second command skips are seen', async (t) => {
  const passAll = (one: Asked): number => (kindOfRun(one) === 'broken' ? 1 : 0);
  const { bench } = fakeBench(passAll);
  const skipping: Bench = {
    ...bench,
    run: async (command, versions, limitMs) => {
      const run = await bench.run(command, versions, limitMs);
      return command === 'full' ? { ...run, output: '# skipped 2' } : run;
    },
  };
  const look = await lookAt(skipping, LIMITS, twoParts(t));
  assert.ok(!('reason' in look));
  assert.equal(look.hasSkippedTests, true);
});

test('an "[ERROR]" that a logger prints is no failed build', () => {
  assert.equal(failureOf('[ERROR] payment refused', new Set(), new Set()), null);
  assert.equal(failureOf('X [ERROR] Unexpected ";"', new Set(), new Set())?.kind, 'load');
});

test('of a repository inside the project, what it ignores is not copied', (t) => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  git(root, 'init', '-q', 'inner');
  put(root, 'inner/.gitignore', '.env\nnode_modules\n');
  put(root, 'inner/a.js', 'a');
  put(root, 'inner/.env', 'SECRET=1');
  put(root, 'inner/node_modules/x/index.js', 'x');
  const copy = makeCopy(root, []);
  t.after(copy.remove);
  assert.deepEqual(readdirSync(join(copy.folder, 'inner')).sort(), ['.gitignore', 'a.js']);
});
