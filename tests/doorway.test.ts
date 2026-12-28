import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { SOURCE_ROOT } from './internals/paths.mjs';

const TESTS = new URL('./', import.meta.url);
const DOORWAY = new URL('./internals/', import.meta.url);
const SOURCE = new URL(`../${SOURCE_ROOT}/`, import.meta.url).href;
const QUOTED = /(\bfrom\s*|\bimport\s*\(?\s*)?(['"`])(\.{1,2}\/[^'"`\n]*)\2/g;

// A file directly in the source folder may be started as a program, so only importing it counts.
const PROGRAM = /^([^/]+\.[cm]?[jt]s)?$/;

// An import of anything in the source folder, or any path into one of its folders: a code
// string handed to a child process has no `from` in front of it.
const reaches = (text, file) =>
  [...text.matchAll(QUOTED)].flatMap(([, isImport, , path]) => {
    const { href } = new URL(path, file);
    if (!href.startsWith(SOURCE)) return [];
    return isImport || !PROGRAM.test(href.slice(SOURCE.length)) ? [path] : [];
  });

test('the finder sees the usual forms of import from the source and leaves programs alone', () => {
  const at = new URL('./a.test.mjs', TESTS);
  const dir = `../${SOURCE_ROOT}`;
  const found = [
    `import { a } from '${dir}/lib/a.mjs';`,
    `} from "${dir}/hook.mjs";`,
    `export * from '${dir}/post.mjs';`,
    `import '${dir}/stop.mjs';`,
    `await import(\`${dir}/session.mjs\`);`,
    `new URL('${dir}/lib/sim/', import.meta.url)`,
    `new URL('${dir}/gate', import.meta.url)`,
    `require('${dir}/kernel/paths.cjs')`,
    `"readFileSync('${dir}/sim/run.ts')"`,
  ];
  for (const text of found) assert.equal(reaches(text, at).length, 1, text);
  const left = [
    `new URL('${dir}/hook.mjs', import.meta.url)`,
    "import { a } from './internals/lib/a.mjs';",
    "import { a } from '../website/scripts/pages.mjs';",
    "const step = 'node /p/scripts/phaseproof.mjs';",
  ];
  for (const text of left) assert.deepEqual(reaches(text, at), [], text);
});

const filesIn = (dir) =>
  readdirSync(dir, { recursive: true })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => /\.[cm]?[jt]s$/.test(name));

const reachedFrom = (dir, name) => {
  const file = new URL(name, dir);
  return reaches(readFileSync(file, 'utf8'), file);
};

test('only tests/internals/ reaches into the source, so moving a function is one edit', () => {
  const files = filesIn(TESTS).filter((name) => !name.startsWith('internals/'));
  assert.ok(files.includes('helpers.ts') && files.includes('fixtures/cli-child.ts'));
  const found = files.flatMap((name) =>
    reachedFrom(TESTS, name).map((path) => `tests/${name}: ${path}`),
  );
  assert.deepEqual(found, [], 'import it from tests/internals/ instead');
});

test('every doorway file leads to the source folder this guard watches', () => {
  const doors = filesIn(DOORWAY).filter((name) => name !== 'paths.mjs');
  assert.ok(doors.includes('lib/project.mjs'));
  assert.deepEqual(doors.filter((name) => reachedFrom(DOORWAY, name).length === 0), []);
});
