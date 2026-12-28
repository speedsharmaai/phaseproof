import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { builtFile, cannotBuild, INSTALL_TOOLING, plan, staleWarning, testFiles } from './run.mjs';
import { isMain } from './is-main.mjs';
import { textValue } from '../src/kernel';

test("the root test list is phaseproof's own top-level test files, sorted, and no example's", () => {
  const files = testFiles();
  assert.ok(files.length > 20);
  assert.ok(files.includes('tests/run.test.ts'));
  assert.ok(files.includes('tests/prepare-example.test.ts'));
  assert.ok(files.includes('tests/shipped.test.mjs'));
  assert.deepEqual(files, [...files].sort());
  assert.ok(
    files.every((f) => /^tests\/[^/]+\.test\.ts$/.test(f) || f === 'tests/shipped.test.mjs'),
  );
});

// run.mjs and the build pick test files by their ending, so one with another ending never runs.
test('no top-level file named like a test is left out of the list', () => {
  const listed = testFiles();
  const named = readdirSync(new URL('./', import.meta.url))
    .filter((name) => /\.test\.[^.]+$/.test(name))
    .map((name) => `tests/${name}`);
  assert.deepEqual(
    named.filter((name) => !listed.includes(name)),
    [],
  );
});

test('every test runs from its built copy, except the golden test, which needs no build', () => {
  assert.equal(builtFile('tests/run.test.ts'), '.build/tests/run.test.mjs');
  assert.equal(builtFile('tests/shipped.test.mjs'), 'tests/shipped.test.mjs');
});

test('--built skips the build and is not handed to node', () => {
  assert.deepEqual(plan(['--built', '--test-only']), { build: false, nodeArgs: ['--test-only'] });
  assert.deepEqual(plan([]), { build: true, nodeArgs: [] });
});

test('a missing toolchain says how to install it, and an old Node says what to run instead', () => {
  assert.equal(cannotBuild({ installed: true, stripsTypes: true }), null);
  assert.ok(cannotBuild({ installed: false, stripsTypes: true })?.includes(INSTALL_TOOLING));
  assert.match(
    textValue(cannotBuild({ installed: false, stripsTypes: false })),
    /Node 22\.18.*test:built/,
  );
});

test('a source file newer than the build is warned about, an older or equal one is not', () => {
  assert.match(
    textValue(staleWarning(2, 1)),
    /^Warning: .*newer than \.build\/.*node tooling\/build\.ts --tests/,
  );
  assert.equal(staleWarning(1, 1), null);
  assert.equal(staleWarning(1, 2), null);
});

test('the helper programs under tests/ know whether they were started or imported', () => {
  assert.equal(isMain(pathToFileURL(textValue(process.argv[1])).href), true);
  assert.equal(isMain(import.meta.url), false);
  assert.equal(isMain('file:///no/such/file.mjs'), false);
});
