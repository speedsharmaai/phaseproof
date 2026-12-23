import { test } from 'node:test';
import assert from 'node:assert/strict';
import { belowFloor, sourceFigures } from '../tooling/coverage-floor.ts';

const file = (lines, branches) => ({
  lines: { covered: lines[0], total: lines[1] },
  branches: { covered: branches[0], total: branches[1] },
});

test('only files of the source folder are added up, and a figure is never rounded up', () => {
  const summary = {
    total: file([0, 100], [0, 100]),
    '/r/src/a.ts': file([1, 1], [2, 3]),
    '/r/src/b.ts': file([1, 2], [0, 0]),
    '/r/tests/a.test.mjs': file([0, 100], [0, 100]),
    '/r/src/table.json': file([100, 100], [0, 0]),
  };
  assert.deepEqual(sourceFigures(summary, '/r/src/'), { lines: 66.66, branches: 66.66 });
});

test('a report with no source file in it counts as 0, not as fully covered', () => {
  assert.deepEqual(sourceFigures({}, '/r/src/'), { lines: 0, branches: 0 });
});

test('each measure under the floor is named, and one on the floor passes', () => {
  const floor = { lines: 97.83, branches: 91.75 };
  assert.deepEqual(belowFloor({ lines: 97.83, branches: 91.75 }, floor), []);
  assert.deepEqual(belowFloor({ lines: 98, branches: 90 }, floor), ['branches: 90% is below the floor of 91.75%']);
});
