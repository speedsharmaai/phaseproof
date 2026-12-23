import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const TESTS = new URL('./', import.meta.url);
const SCRIPTS = new URL('../scripts/', import.meta.url).href;
const QUOTED = /(\bfrom\s*|\bimport\s*\(?\s*)?(['"`])(\.{1,2}\/[^'"`\n]*)\2/g;

// An import of anything in scripts/, or any path into its two source folders: a code string handed to
// a child process has no `from` in front of it. Starting a shipped program by its path is neither.
const reaches = (text, file) =>
  [...text.matchAll(QUOTED)].flatMap(([, isImport, , path]) => {
    const { href } = new URL(path, file);
    if (!href.startsWith(SCRIPTS)) return [];
    return isImport || /^(lib|hosts)(\/|$)/.test(href.slice(SCRIPTS.length)) ? [path] : [];
  });

test('the finder sees every form of import from scripts/ and leaves programs alone', () => {
  const at = new URL('./a.test.mjs', TESTS);
  const dir = '../scripts';
  const found = [
    `import { a } from '${dir}/lib/a.mjs';`,
    `} from "${dir}/hook.mjs";`,
    `export * from '${dir}/post.mjs';`,
    `import '${dir}/stop.mjs';`,
    `await import(\`${dir}/session.mjs\`);`,
    `new URL('${dir}/lib/sim/', import.meta.url)`,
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

test('only tests/internals/ reaches into scripts/, so moving a function is one edit', () => {
  const files = readdirSync(TESTS, { recursive: true })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => /\.[cm]?js$/.test(name) && !name.startsWith('internals/'));
  assert.ok(files.includes('helpers.mjs') && files.includes('fixtures/cli-child.mjs'));
  const found = files.flatMap((name) => {
    const file = new URL(name, TESTS);
    return reaches(readFileSync(file, 'utf8'), file).map((path) => `tests/${name}: ${path}`);
  });
  assert.deepEqual(found, [], 'import it from tests/internals/ instead');
});
