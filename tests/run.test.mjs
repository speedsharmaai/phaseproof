import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testFiles } from './run.mjs';

test('the root test list is phaseproof\'s own top-level test files, sorted, and no example\'s', () => {
  const files = testFiles();
  assert.ok(files.length > 20);
  assert.ok(files.includes('tests/run.test.mjs'));
  assert.ok(files.includes('tests/prepare-example.test.mjs'));
  assert.deepEqual(files, [...files].sort());
  assert.ok(files.every((f) => /^tests\/[^/]+\.test\.mjs$/.test(f)));
});
