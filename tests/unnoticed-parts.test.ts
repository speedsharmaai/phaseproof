// Phase 18, section 2: splitting a change into parts and undoing them.
import assert from 'node:assert/strict';
import { readFileSync, rmSync, symlinkSync } from 'node:fs';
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
import { commitAll, git, put, tempProject } from './helpers';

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
