import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { SOURCE_ROOT } from './places';

test('the source holds no JavaScript', () => {
  const files = readdirSync(new URL(`../${SOURCE_ROOT}/`, import.meta.url), {
    recursive: true,
    encoding: 'utf8',
  });
  assert.ok(files.length > 100, `${files.length} files read`);
  assert.deepEqual(
    files.filter((name) => /\.([cm]?js|jsx)$/.test(name)),
    [],
  );
});
