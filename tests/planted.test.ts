import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { BUGS, testsFor, timesIn } from '../tooling/planted';

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

test('every planted bug still finds its line, once, and changes it', () => {
  for (const { what, file, now, planted } of BUGS) {
    assert.equal(
      timesIn(read(file), now),
      1,
      `${what}: tooling/planted.ts has an old line of ${file}`,
    );
    assert.notEqual(planted, now, what);
  }
});

test('the tests a planted bug names exist', () => {
  for (const name of testsFor(BUGS)) {
    assert.ok(existsSync(new URL(`./${name}.test.ts`, import.meta.url)), name);
  }
});

test('there are twelve planted bugs, each with words of its own', () => {
  assert.equal(new Set(BUGS.map(({ what }) => what)).size, 12);
});
