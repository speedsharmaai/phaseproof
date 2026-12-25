import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOURCE_ROOT } from './internals/paths.mjs';

test('the hosts table imports nothing, so the website build can load it with plain Node', () => {
  const source = readFileSync(new URL(`../${SOURCE_ROOT}/install/hosts.ts`, import.meta.url), 'utf8');
  // The table's own words say "from", so only a statement that names a file counts.
  assert.doesNotMatch(source, /^\s*(import\b|export\s+(\*|\{[^}]*\})\s*from\b)/m);
});
