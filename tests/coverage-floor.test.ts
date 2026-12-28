import { test } from 'node:test';
import assert from 'node:assert/strict';
import { belowFloor, hasOwnCode, sourceFigures } from '../tooling/coverage-floor.ts';

type Figure = [covered: number, total: number];
const file = (lines: Figure, branches: Figure) => ({
  lines: { covered: lines[0], total: lines[1] },
  branches: { covered: branches[0], total: branches[1] },
});

test('only the listed source files are added up, and a figure is never rounded up', () => {
  const summary = {
    total: file([0, 100], [0, 100]),
    '/r/src/a.ts': file([1, 1], [2, 3]),
    '/r/src/b.ts': file([1, 2], [0, 0]),
    '/r/tests/a.test.mjs': file([0, 100], [0, 100]),
  };
  const sources = [
    { file: '/r/src/a.ts', lines: 1 },
    { file: '/r/src/b.ts', lines: 2 },
  ];
  assert.deepEqual(sourceFigures(summary, sources), { lines: 66.66, branches: 66.66 });
});

test('a source file that no test loads counts as uncovered, not as absent', () => {
  const summary = { '/r/src/a.ts': file([3, 3], [1, 1]) };
  const sources = [
    { file: '/r/src/a.ts', lines: 3 },
    { file: '/r/src/never.ts', lines: 1 },
  ];
  assert.deepEqual(sourceFigures(summary, sources), { lines: 75, branches: 50 });
});

test('a file of imports and re-exports has nothing to run, and a statement of its own does', () => {
  const passing = [
    '',
    'export { a, b } from "./a";\n',
    'export * from "./b";\n',
    'import a from "./a.json" with { type: "json" };\nexport { a };\n',
    'import "./c";\nimport { d } from "./d";\nexport {\n  d\n};\n',
  ];
  for (const code of passing) assert.equal(hasOwnCode(code), false, code);
  for (const code of ['export const a = 1;\n', 'import { a } from "./a";\na();\n'])
    assert.equal(hasOwnCode(code), true, code);
});

test('each measure under the floor is named, and one on the floor passes', () => {
  const floor = { lines: 97.83, branches: 91.75 };
  assert.deepEqual(belowFloor({ lines: 97.83, branches: 91.75 }, floor), []);
  assert.deepEqual(belowFloor({ lines: 98, branches: 90 }, floor), [
    'branches: 90% is below the floor of 91.75%',
  ]);
});
