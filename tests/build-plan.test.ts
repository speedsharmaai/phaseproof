import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  banner,
  repoRoot,
  SHIPPED_ENTRIES,
  sourceLocation,
  strays,
  testSources,
} from '../tooling/plan.ts';
import { textValue, parseJson } from '../src/kernel';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

test('every shipped entry has a source', () => {
  for (const source of Object.values(SHIPPED_ENTRIES))
    assert.ok(existsSync(join(ROOT, source)), source);
});

// Inside one bundle an imported entry file runs too: the command would run twice, the second time
// without the rule that `approve` needs a terminal.
test('no file of the source imports an entry file, another entry file included', () => {
  const src = pathToFileURL(join(ROOT, 'src/')).href;
  const entries = Object.values(SHIPPED_ENTRIES).map(
    (source) => new URL(source.replace(/\.[^.]+$/, ''), pathToFileURL(ROOT)).href,
  );
  const files = readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' }).filter(
    (name) => /\.(ts|mjs)$/.test(name),
  );
  assert.ok(
    files.filter((name) => name.startsWith('entries')).length >= 6,
    'the entry files were read',
  );
  const found = files.flatMap((name) => {
    const file = pathToFileURL(join(ROOT, 'src', name));
    const text = readFileSync(file, 'utf8');
    return [...text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.[^'"]*)['"]/g)]
      .map(([, path]) => new URL(textValue(path), file).href.replace(/\.(ts|mjs|js)$/, ''))
      .filter((target) => entries.includes(target) || target.startsWith(`${src}entries/`))
      .map((target) => `src/${name}: ${target.slice(src.length)}`);
  });
  assert.deepEqual(found, []);
});

test('the opening comment names the source and the build command', () => {
  assert.equal(
    banner('src/a.ts'),
    '// Built from src/a.ts by `node tooling/build.ts`. Change the source, not this file.',
  );
});

test('every test file but the golden one is bundled, and the programs they start', () => {
  const sources = testSources(['a.test.ts', 'shipped.test.mjs', 'helpers.ts']);
  assert.ok(sources.includes('a.test.ts') && sources.includes('fixtures/cli-child.ts'));
  assert.ok(!sources.includes('shipped.test.mjs') && !sources.includes('helpers.ts'));
});

test('a file no entry builds is removed only if git tracks it or coverage left it there', () => {
  const found = [
    'scripts/hook.mjs',
    'scripts/lib/empty.order',
    'scripts/lib/old.mjs',
    'scripts/hook.mjs.map',
    'scripts/mine.mjs',
    'scripts/.DS_Store',
  ];
  assert.deepEqual(
    strays(found, { tracked: ['scripts/lib/old.mjs'], ignored: ['scripts/.DS_Store'] }),
    {
      remove: ['scripts/lib/old.mjs', 'scripts/hook.mjs.map'],
      refuse: ['scripts/mine.mjs'],
    },
  );
});

test('a bundled test keeps the location of its source file', () => {
  const file = join(ROOT, 'tests', 'a.test.mjs');
  const found = sourceLocation(file);
  assert.equal(parseJson(textValue(found['import.meta.url'])), pathToFileURL(file).href);
  assert.equal(parseJson(textValue(found['import.meta.filename'])), file);
  assert.equal(parseJson(textValue(found['import.meta.dirname'])), join(ROOT, 'tests'));
});

test('the repository root is the folder above tooling/', () => {
  assert.equal(repoRoot(pathToFileURL(join(ROOT, 'tooling', 'build.ts')).href), ROOT);
});
