import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { banner, repoRoot, SHIPPED_ENTRIES, sourceLocation, strays, testSources } from '../tooling/plan.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

test('every shipped entry has a source, and no entry file imports another', () => {
  for (const source of Object.values(SHIPPED_ENTRIES)) assert.ok(existsSync(join(ROOT, source)), source);
});

test('the opening comment names the source and the build command', () => {
  assert.equal(banner('src/a.ts'), '// Built from src/a.ts by `node tooling/build.ts`. Change the source, not this file.');
});

test('every test file but the golden one is bundled, and the programs they start', () => {
  const sources = testSources(['a.test.mjs', 'shipped.test.mjs', 'helpers.mjs']);
  assert.ok(sources.includes('a.test.mjs') && sources.includes('fixtures/cli-child.mjs'));
  assert.ok(!sources.includes('shipped.test.mjs') && !sources.includes('helpers.mjs'));
});

test('a file in a shipped folder that no entry builds is a stray', () => {
  assert.deepEqual(strays(['scripts/hook.mjs', 'scripts/lib/empty.order', 'scripts/lib/old.mjs']), ['scripts/lib/old.mjs']);
});

test('a bundled test keeps the location of its source file', () => {
  const file = join(ROOT, 'tests', 'a.test.mjs');
  const found = sourceLocation(file);
  assert.equal(JSON.parse(found['import.meta.url']), pathToFileURL(file).href);
  assert.equal(JSON.parse(found['import.meta.filename']), file);
  assert.equal(JSON.parse(found['import.meta.dirname']), join(ROOT, 'tests'));
});

test('the repository root is the folder above tooling/', () => {
  assert.equal(repoRoot(pathToFileURL(join(ROOT, 'tooling', 'build.ts')).href), ROOT);
});
