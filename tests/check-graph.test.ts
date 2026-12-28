import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { graphProblems } from '../tooling/graph.ts';
import { field } from '../src/kernel';

type Edges = Record<string, string[]>;
const graph = (edges: Edges) =>
  new Map(Object.entries(edges).map(([from, to]) => [from, new Set(to)]));
const problems = (edges: Edges) => graphProblems(graph(edges));

test('imports that go down, and through an index, are accepted', () => {
  assert.deepEqual(
    problems({
      'src/entries/hook.ts': ['src/lib/a.mjs', 'src/kernel/io/index.ts'],
      'src/lib/a.mjs': ['src/phase/index.ts', 'src/phase/io/index.ts'],
      'src/phase/io/read.ts': ['src/phase/parse.ts', 'src/kernel/index.ts'],
      'src/phase/io/index.ts': ['src/phase/io/read.ts'],
      'src/phase/parse.ts': [],
      'src/phase/index.ts': ['src/phase/parse.ts'],
      'src/kernel/index.ts': [],
      'src/kernel/io/index.ts': [],
    }),
    [],
  );
});

test('a file in kernel/ that imports from phase/ is reported', () => {
  const found = problems({ 'src/kernel/a.ts': ['src/phase/index.ts'], 'src/phase/index.ts': [] });
  assert.deepEqual(found, ['src/kernel/a.ts -> src/phase/index.ts: goes up to a folder above it']);
});

test('a converted folder may not use the JavaScript that is not sorted yet', () => {
  const found = problems({ 'src/phase/a.ts': ['src/lib/b.mjs'], 'src/lib/b.mjs': [] });
  assert.match(found.join(), /phase\/a\.ts -> src\/lib\/b\.mjs: goes up/);
});

test('an import that skips the index of another folder is reported, one inside it is not', () => {
  const found = problems({
    'src/lib/a.mjs': ['src/kernel/text.ts'],
    'src/kernel/io/b.ts': ['src/kernel/text.ts'],
    'src/kernel/text.ts': [],
  });
  assert.deepEqual(found, ["src/lib/a.mjs -> src/kernel/text.ts: skips that folder's index.ts"]);
});

test('a file that is not at an edge may not import from io/', () => {
  const found = problems({
    'src/phase/parse.ts': ['src/kernel/io/index.ts'],
    'src/kernel/io/index.ts': [],
  });
  assert.match(found.join(), /phase\/parse\.ts .*reaches io\//);
});

test('a cycle is named once, with every file in it, when a converted file is part of it', () => {
  const found = problems({
    'src/kernel/a.ts': ['src/kernel/b.ts'],
    'src/kernel/b.ts': ['src/kernel/c.ts'],
    'src/kernel/c.ts': ['src/kernel/a.ts'],
  });
  assert.deepEqual(found, ['import cycle: src/kernel/a.ts, src/kernel/b.ts, src/kernel/c.ts']);
});

test('a cycle among files that are all still JavaScript waits for the section that converts it', () => {
  assert.deepEqual(
    problems({ 'src/lib/a.mjs': ['src/lib/b.mjs'], 'src/lib/b.mjs': ['src/lib/a.mjs'] }),
    [],
  );
});

test('forbidden and unknown folder names are reported', () => {
  assert.deepEqual(problems({ 'src/kernel/utils/a.ts': [] }), [
    'src/kernel/utils: a folder may not be called utils',
  ]);
  assert.match(
    problems({ 'src/things/a.ts': [] }).join(),
    /src\/things: the order .* does not name/,
  );
});

const CHECK = fileURLToPath(new URL('../tooling/check-graph.ts', import.meta.url));

const run = (files: Record<string, string>) => {
  const root = mkdtempSync(join(tmpdir(), 'pp-graph-'));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    return spawnSync(process.execPath, [CHECK, root], { encoding: 'utf8' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

// The command needs a Node that runs TypeScript. The rules above hold on every version.
const skip = !field(process.features, 'typescript') && 'this Node cannot run the check';

test('the command sees an import of types only, which the bundler drops', { skip }, () => {
  const result = run({
    'src/kernel/index.ts': "import type { Phase } from '../phase';\nexport type A = Phase;\n",
    'src/phase/index.ts': 'export type Phase = string;\n',
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /src\/kernel\/index\.ts -> src\/phase\/index\.ts: goes up/);
});

test('the command reports 0 problems and exits 0 for a tree that keeps the rules', { skip }, () => {
  const result = run({
    'src/kernel/index.ts': 'export const one = 1;\n',
    'src/phase/index.ts': "export { one } from '../kernel';\n",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /0 problem/);
});

test('a .mjs file in a converted folder is reported, and so is what it imports upwards', () => {
  const found = problems({ 'src/kernel/a.mjs': ['src/phase/index.ts'], 'src/phase/index.ts': [] });
  assert.deepEqual(found, [
    'src/kernel/a.mjs: a converted folder holds only .ts and .json files',
    'src/kernel/a.mjs -> src/phase/index.ts: goes up to a folder above it',
  ]);
});

test('other kinds of file are reported wherever they are', () => {
  const kinds = ['src/lib/a.js', 'src/lib/b.mts', 'src/kernel/c.cjs', 'src/entries/d.tsx'];
  const found = problems(Object.fromEntries(kinds.map((file) => [file, []])));
  assert.equal(found.length, kinds.length);
});

test('JSON of another folder skips its index like any other file', () => {
  const found = problems({ 'src/lib/a.mjs': ['src/phase/table.json'], 'src/phase/table.json': [] });
  assert.deepEqual(found, ["src/lib/a.mjs -> src/phase/table.json: skips that folder's index.ts"]);
});

test('an import that leaves src/ is reported', () => {
  const found = problems({ 'src/lib/a.mjs': ['package.json'] });
  assert.deepEqual(found, ['src/lib/a.mjs -> package.json: leaves src/']);
});

test('the command reads .js and .mts files, and sees imports that leave src/', { skip }, () => {
  const result = run({
    'package.json': '{}',
    'src/kernel/index.ts': "export { default } from '../../package.json';\n",
    'src/lib/a.js': "import '../kernel/index.ts';\n",
    'src/lib/b.mts': 'export const two = 2;\n',
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /src\/kernel\/index\.ts -> package\.json: leaves src/);
  assert.match(result.stderr, /src\/lib\/a\.js: a converted folder holds only/);
  assert.match(result.stderr, /src\/lib\/b\.mts: a converted folder holds only/);
});
