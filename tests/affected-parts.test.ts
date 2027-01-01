// Phase 17, part by part.
import assert from 'node:assert/strict';
import { readFileSync, renameSync, rmSync, symlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { codeLines } from '../src/affected/comments';
import { generatedIn, linesByPath, summaryOf } from '../src/affected/diff';
import { findBase } from '../src/affected/io/base';
import { readChangedFiles } from '../src/affected/io/changes';
import { listAffected } from '../src/affected/io/list';
import { judgeFile, MAX_BYTES, MAX_LINE, type Content, type Rules } from '../src/affected/left-out';
import { allNames, nameChange, type Edit } from '../src/affected/names';
import { rank, type Scan } from '../src/affected/rank';
import { firstLines, isName, wordsIn } from '../src/affected/words';
import { isTestFile, isTestOrBesideTests } from '../src/gate';
import { setField } from '../src/kernel';
import { commitAll, git, put, range, tempProject } from './helpers';

for (const key of Object.keys(process.env).filter((name) => name.startsWith('GIT_'))) {
  delete process.env[key];
}

type Files = Readonly<Record<string, string | Buffer>>;

const write = (root: string, files: Files): void => {
  for (const [file, text] of Object.entries(files)) put(root, file, text);
};

const repository = (t: TestContext, files: Files, branch = 'main'): string => {
  const root = tempProject(t);
  git(root, 'init', '-q', '-b', branch);
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'config', 'core.autocrlf', 'false');
  write(root, files);
  commitAll(root);
  return root;
};

const listOf = (root: string, base: string | null = null) => {
  const found = listAffected(root, base);
  assert.ok(found.ok, JSON.stringify(found));
  return found;
};

const paths = (root: string): readonly string[] => listOf(root).entries.map(({ path }) => path);

const names = (root: string): readonly string[] => [...allNames(listOf(root).changes)].sort();

const text = (value: string): Content => ({
  size: Buffer.byteLength(value),
  read: () => value,
});

const RULES: Rules = { docPaths: ['docs/'], isGenerated: (path) => path === 'out/built.js' };

const why = (path: string, content: Content = text('const value = 1;\n')): string => {
  const judged = judgeFile(path, content, RULES);
  return judged.kept ? 'kept' : judged.why;
};

test('words are four letters or more, whole, in any alphabet, and not everybody uses them', () => {
  const found = wordsIn('const $element = मित्रवत.findMessage(uuid, v4, id_v2, uuidv5, 12345);');
  assert.deepEqual(found.filter(isName), ['$element', 'मित्रवत', 'findMessage', 'uuid', 'uuidv5']);
  for (const word of ['function', 'error', 'args', 'kwargs']) {
    assert.equal(isName(word), false, word);
  }
  assert.equal(isName('Promise'), false);
  for (const name of ['promised', 'store', 'message', 'hasOwnership', 'toStringify']) {
    assert.equal(isName(name), true, name);
  }
  assert.equal(isName('constructor'), false);
});

test('the first line of each wanted word, with CRLF, and names an object has too', () => {
  const source = 'alpha\r\nbeta alpha\r\nconstructors __proto__x valueOfAll\r\n';
  const found = firstLines(source, () => true);
  assert.equal(found.get('alpha'), 1);
  assert.equal(found.get('beta'), 2);
  assert.equal(found.get('constructors'), 3);
  assert.equal(firstLines(source, (word) => word === 'constructor').size, 0);
});

test('a decomposed letter and a composed one are the same name', () => {
  assert.deepEqual(wordsIn('cafe\u0301s'), wordsIn('caf\u00e9s'));
});

test('a line that is only a comment, by the marks of its language', () => {
  const only: readonly (readonly [string, string])[] = [
    ['a.ts', '  // words'],
    ['a.js', '/* words'],
    ['a.java', ' * words'],
    ['a.go', ' */'],
    ['a.rs', '*\r'],
    ['a.c', '*'],
    ['a.c', '*/'],
    ['A.KT', '// words'],
    ['a.css', '// words'],
    ['a.less', '/* words */'],
    ['a.py', '  # words'],
    ['a.toml', '#words'],
    ['a.sql', '-- words'],
    ['a.lua', '--words'],
    ['a.html', '<!-- words -->'],
    ['a.vue', '<!-- words'],
    ['a.svelte', '// words'],
    ['a.vue', ' * words'],
  ];
  for (const [path, line] of only) assert.deepEqual(codeLines([line], path), [], `${path} ${line}`);
});

test('what looks like a comment elsewhere is code here', () => {
  const code: readonly (readonly [string, string])[] = [
    ['a.c', '#include <stdio.h>'],
    ['a.ts', '#private = 1;'],
    ['a.css', '* { color: red }'],
    ['a.css', '--custom-property: 1px;'],
    ['a.ts', '*generator() {}'],
    ['a.ts', '*\tfactor'],
    ['a.ts', 'run(); // words'],
    ['a.ts', 'inside a block comment, with no mark'],
    ['a.py', '// words'],
    ['a.json', '// words'],
    ['Makefile', '# words'],
  ];
  for (const [path, line] of code) assert.deepEqual(codeLines([line], path), [line], path);
});

test('tests and what tests keep beside them, at any depth', () => {
  const beside = [
    'test/a.json',
    'src/tests/data.bin',
    'a/b/__tests__/helper.js',
    'fixtures/a.json',
    'src/fixture/a.js',
    'a/__fixtures__/x',
    'src/__snapshots__/a.snap',
    'pkg/testdata/in.txt',
    'src/__mocks__/fs.js',
    'src/a.test.ts',
    'spec/a.js',
  ];
  for (const path of beside) assert.equal(isTestOrBesideTests(path), true, path);
  const code = ['src/latest/a.js', 'spec/openapi.yaml', 'mocks/server.js', 'src/test.js'];
  for (const path of code) assert.equal(isTestOrBesideTests(path), false, path);
  assert.equal(isTestFile('test/fixtures/a.js'), false, 'the narrower one stays as it was');
});

test('every kind of file that is left out, and its twin that is not', () => {
  const left: readonly (readonly [string, string])[] = [
    ['.phaseproof/state.json', 'state'],
    ['sub/.PhaseProof/a.js', 'state'],
    ['.env', 'secret'],
    ['app/.env.local', 'secret'],
    ['certs/server.pem', 'secret'],
    ['credentials.json', 'secret'],
    ['home/.aws/config', 'secret'],
    ['README.md', 'docs'],
    ['docs/site.js', 'docs'],
    ['a/test/x.js', 'test'],
    ['package-lock.json', 'lockfile'],
    ['web/pnpm-lock.yaml', 'lockfile'],
    ['Cargo.lock', 'lockfile'],
    ['go.sum', 'lockfile'],
    ['gradle.lockfile', 'lockfile'],
    ['out/built.js', 'generated'],
  ];
  for (const [path, expected] of left) assert.equal(why(path), expected, path);
  for (const path of ['src/env.js', 'src/lock.js', 'src/docs.js', 'src/package.json']) {
    assert.equal(why(path), 'kept', path);
  }
});

test('binary, over 1 MB and a long line, each with the largest that is kept', () => {
  assert.equal(why('a.png', text('PNG\0\0')), 'binary');
  assert.equal(why('a.js', { size: MAX_BYTES + 1, read: () => assert.fail('read') }), 'large');
  assert.equal(why('a.js', { size: MAX_BYTES, read: () => 'ok' }), 'kept');
  assert.equal(why('a.js', text(`a\n${'x'.repeat(MAX_LINE + 1)}\n`)), 'long-line');
  assert.equal(why('a.js', text(`${'x'.repeat(MAX_LINE)}\r\n`)), 'kept');
  assert.equal(why('a.js', { size: 1, read: () => null }), 'unreadable');
});

test('a file its path rules out is never opened', () => {
  assert.equal(why('.env', { size: 1, read: () => assert.fail('opened') }), 'secret');
});

const scan = (path: string, words: readonly string[]): Scan => ({
  path,
  lines: new Map(words.map((word, at) => [word, at + 1])),
});

test('a name in 30 unchanged files counts, and one in 31 does not', () => {
  const users = (count: number) => range(count).map((at) => scan(`f${at}.js`, ['shared']));
  assert.equal(rank(users(30), new Set(['shared'])).length, 30);
  assert.deepEqual(rank(users(31), new Set(['shared'])), []);
});

test('the rarest names first, equal scores by path, and names by worth then alphabet', () => {
  const wanted = new Set(['aaaa', 'bbbb', 'cccc', 'dddd', 'eeee', 'ffff', 'rare', 'constructor']);
  const found = rank(
    [
      scan('z.js', ['rare']),
      scan('b.js', ['cccc', 'bbbb']),
      scan('a.js', ['bbbb', 'cccc']),
      scan('B.js', ['ffff', 'eeee', 'dddd', 'cccc', 'bbbb', 'aaaa']),
      scan('none.js', ['other']),
      scan('own.js', ['constructor']),
    ],
    wanted,
  );
  assert.deepEqual(
    found.map(({ path }) => path),
    ['B.js', 'own.js', 'z.js', 'a.js', 'b.js'],
  );
  assert.deepEqual(found[0]?.names, ['aaaa', 'dddd', 'eeee', 'ffff', 'bbbb']);
  assert.equal(found[0]?.line, 1);
});

test('sums of different fractions that are equal tie, and go by path', () => {
  // 1/3 + 1/6 is 1/2.
  const with2 = [scan('a.js', ['half']), scan('x.js', ['half'])];
  const more = [
    scan('b.js', ['third', 'sixth']),
    ...range(2).map((at) => scan(`t${at}.js`, ['third'])),
    ...range(5).map((at) => scan(`s${at}.js`, ['sixth'])),
  ];
  const found = rank([...more, ...with2], new Set(['half', 'third', 'sixth']));
  assert.deepEqual(
    found.slice(0, 3).map(({ path }) => path),
    ['a.js', 'b.js', 'x.js'],
  );
});

test('the line is the first one that uses a name that still counts', () => {
  const wide = range(31).map((at) => scan(`w${at}.js`, ['wide']));
  const found = rank([scan('a.js', ['wide', 'rare']), ...wide], new Set(['wide', 'rare']));
  assert.deepEqual(found, [{ path: 'a.js', line: 2, names: ['rare'] }]);
});

test('the records and counts of git, a rename among them', () => {
  const ids = `${'1'.repeat(40)} ${'0'.repeat(40)}`;
  const output = [
    `:100644 100644 ${ids} M`,
    'a b.js',
    `:100644 100644 ${ids} R090`,
    'old.js',
    'new.js',
    `:100644 100755 ${ids} M`,
    'run.sh',
    '1\t0\ta b.js',
    '0\t0\t',
    'old.js',
    'new.js',
    '-\t-\trun.sh',
    '',
  ].join('\0');
  const { records, counts } = summaryOf(output);
  assert.deepEqual(
    records.map(({ status, path, from, isSameFile }) => [status, path, from, isSameFile]),
    [
      ['M', 'a b.js', null, true],
      ['R', 'new.js', 'old.js', false],
      ['M', 'run.sh', null, false],
    ],
  );
  assert.equal(counts.get('new.js')?.isBinary, false);
  assert.equal(counts.get('run.sh')?.isBinary, true);
});

test('the added and removed lines of a patch, a removed comment that looks like a header too', () => {
  const patch = [
    'diff --git b/q.sql b/q.sql',
    'index 1..2 100644',
    '--- b/q.sql',
    '+++ b/q.sql',
    '@@ -1 +1 @@',
    '--- removed comment',
    '+++ added',
    '\\ No newline at end of file',
    'diff --git b/gone.js b/gone.js',
    '--- b/gone.js',
    '+++ /dev/null',
    '@@ -1 +0,0 @@',
    '-gone',
    'diff --git b/m b/n',
    'similarity index 100%',
    '',
  ].join('\n');
  const found = linesByPath(patch);
  assert.deepEqual(found.get('q.sql'), { added: ['++ added'], removed: ['-- removed comment'] });
  assert.deepEqual(found.get('gone.js'), { added: [], removed: ['gone'] });
  assert.equal(found.size, 2);
});

test('generated is set or true, and nothing else', () => {
  const output = ['a', 'b', 'c', 'd', 'e']
    .map((path, at) => {
      const value = ['set', 'true', 'unset', 'unspecified', 'false'][at];
      return `${path}\0linguist-generated\0${value}\0`;
    })
    .join('');
  assert.deepEqual([...generatedIn(output)], ['a', 'b']);
});

const edit = (parts: Partial<Edit>): Edit => ({
  kind: 'changed',
  path: 'src/a.js',
  from: null,
  isBinary: false,
  added: [],
  removed: [],
  ...parts,
});

const namesOf = (parts: Partial<Edit>, current: string | null = 'x'): readonly string[] => [
  ...nameChange(edit(parts), current === null ? null : text(current), RULES).names,
];

test('a changed file gives the names of its added and removed lines, without comments', () => {
  const found = namesOf({ added: ['addedName();', '// commented'], removed: ['removedName();'] });
  assert.deepEqual(found, ['addedName', 'removedName']);
});

test('a new file gives the names of all its lines', () => {
  assert.deepEqual(namesOf({ kind: 'new' }, '# heading\nfirstName = 1;\n'), [
    'heading',
    'firstName',
  ]);
});

test('a moved or deleted file gives its old base name, split as the text is', () => {
  const moved = namesOf({ kind: 'moved', path: 'src/b.js', from: 'src/markAsRead.draft-kit.js' });
  assert.deepEqual(moved, ['markAsRead', 'draft']);
  const deleted = namesOf({ kind: 'deleted', path: 'x/mark-as-seen.svelte' }, null);
  assert.deepEqual(deleted, ['mark', 'seen']);
  assert.deepEqual(namesOf({ kind: 'deleted', path: 'src/index.js' }, null), []);
});

test('a file that is left out gives no names, moved or deleted or not', () => {
  assert.deepEqual(namesOf({ path: 'README.md', added: ['someName'] }), []);
  assert.deepEqual(namesOf({ path: 'out/built.js', added: ['someName'] }), []);
  assert.deepEqual(namesOf({ added: ['someName'] }, 'x\0'), []);
  assert.deepEqual(namesOf({ added: ['someName'] }, null), []);
  assert.deepEqual(namesOf({ kind: 'deleted', path: 'art/logoBanner.png', isBinary: true }), []);
  const bundle = {
    kind: 'deleted',
    path: 'dist/mainBundle.js',
    removed: ['x'.repeat(5000)],
  } as const;
  assert.deepEqual(namesOf(bundle, null), []);
});

const USERS = {
  'src/use.js': 'startEngine(engineSpeed);\n',
  'src/other.js': 'unrelated();\n',
};

test('a move git recognises gives the changed lines and the old base name', (t) => {
  const body = range(20)
    .map((at) => `const line${at} = ${at};`)
    .join('\n');
  const root = repository(t, {
    'src/oldEngine.js': `${body}\nstopEngine();\n`,
    'src/use.js': "import './oldEngine.js';\n",
  });
  git(root, 'mv', 'src/oldEngine.js', 'src/newEngine.js');
  put(root, 'src/newEngine.js', `${body}\nstartEngine();\n`);
  const found = listOf(root);
  assert.deepEqual(
    found.changes.map(({ kind, path, from }) => [kind, path, from]),
    [['moved', 'src/newEngine.js', 'src/oldEngine.js']],
  );
  assert.deepEqual(names(root), ['oldEngine', 'startEngine', 'stopEngine']);
  assert.deepEqual(paths(root), ['src/use.js']);
  assert.deepEqual(
    readChangedFiles(root, 'HEAD').map(({ kind, path }) => [kind, path]),
    [
      ['new', 'src/newEngine.js'],
      ['deleted', 'src/oldEngine.js'],
    ].sort((a, b) => (String(a[1]) < String(b[1]) ? -1 : 1)),
  );
});

test('a move git does not see is a deleted file and a new one', (t) => {
  const root = repository(t, {
    'src/oldEngine.js': 'startEngine();\n',
    'src/use.js': "import './oldEngine.js';\n",
  });
  renameSync(join(root, 'src/oldEngine.js'), join(root, 'src/newEngine.js'));
  assert.deepEqual(
    listOf(root).changes.map(({ kind, path }) => [kind, path]),
    [
      ['deleted', 'src/oldEngine.js'],
      ['new', 'src/newEngine.js'],
    ],
  );
  assert.deepEqual(names(root), ['oldEngine', 'startEngine']);
});

test('committed, staged, unstaged and untracked changes all count, and CRLF is read', (t) => {
  const root = repository(t, {
    'src/a.js': 'a\r\n',
    'src/b.js': 'b\r\n',
    'src/use.js': 'x\r\ncommittedName stagedName unstagedName untrackedName\r\n',
  });
  git(root, 'switch', '-q', '-c', 'work');
  put(root, 'src/a.js', 'a\r\ncommittedName\r\n');
  commitAll(root);
  put(root, 'src/b.js', 'b\r\nstagedName\r\n');
  git(root, 'add', 'src/b.js');
  put(root, 'src/a.js', 'a\r\ncommittedName\r\nunstagedName\r\n');
  put(root, 'src/c.js', '*\r\nuntrackedName\r\n');
  assert.deepEqual(names(root), ['committedName', 'stagedName', 'unstagedName', 'untrackedName']);
  assert.deepEqual(listOf(root).entries, [
    {
      path: 'src/use.js',
      line: 2,
      names: ['committedName', 'stagedName', 'unstagedName', 'untrackedName'],
    },
  ]);
});

test('left-out files are neither listed nor read for names, by git and disk', (t) => {
  const uses = 'startEngine();\n';
  const root = repository(t, {
    ...USERS,
    '.gitattributes': 'gen/** linguist-generated\n',
    'src/engine.js': 'engineSpeed;\n',
    'gen/use.js': uses,
    'gen/change.js': 'one\n',
    'test/use.js': uses,
    'docs/use.js': uses,
    'yarn.lock': uses,
    '.env': uses,
    'big.txt': `${uses}${'y\n'.repeat(MAX_BYTES / 2)}`,
    'min.js': `startEngine();${'z;'.repeat(3000)}\n`,
    'blob.bin': 'startEngine\0',
    'grow.js': 'x\n',
  });
  put(root, 'src/engine.js', 'startEngine();\n');
  put(root, 'gen/change.js', 'generatedName();\n');
  put(root, '.env', 'secretName=1\n');
  put(root, 'grow.js', `hugeName\n${'y\n'.repeat(MAX_BYTES)}`);
  put(root, 'blob.bin', 'binaryName\0');
  put(root, '.phaseproof/x.js', uses);
  assert.deepEqual(names(root), ['engineSpeed', 'startEngine']);
  assert.deepEqual(paths(root), ['src/use.js']);
});

test('a link is not followed', { skip: process.platform === 'win32' }, (t) => {
  const outside = tempProject(t);
  put(outside, 'far.js', 'startEngine();\n');
  const root = repository(t, { 'src/engine.js': 'x\n' });
  symlinkSync(join(outside, 'far.js'), join(root, 'src/link.js'));
  put(root, 'src/engine.js', 'startEngine();\n');
  assert.deepEqual(paths(root), []);
});

test('a file that was only touched is not a change, and nothing is written', (t) => {
  const root = repository(t, { ...USERS, 'art.bin': 'a\0b', 'src/engine.js': 'x\n' });
  const later = new Date(Date.now() + 60_000);
  for (const file of ['src/use.js', 'art.bin']) utimesSync(join(root, file), later, later);
  const index = readFileSync(join(root, '.git/index'));
  assert.deepEqual(listOf(root).changes, []);
  put(root, 'src/engine.js', 'startEngine(engineSpeed);\n');
  assert.deepEqual(paths(root), ['src/use.js']);
  assert.deepEqual(readFileSync(join(root, '.git/index')), index);
});

test('deleted files give their names, large and binary ones do not', (t) => {
  const root = repository(t, {
    ...USERS,
    'src/engine.js': 'startEngine();\n',
    'src/emptyThing.js': '',
    'art/logoBanner.png': 'a\0b',
    'data/hugeTable.csv': 'y\n'.repeat(MAX_BYTES),
  });
  for (const file of ['src/engine.js', 'src/emptyThing.js', 'art', 'data']) {
    rmSync(join(root, file), { recursive: true });
  }
  assert.deepEqual(names(root), ['emptyThing', 'engine', 'startEngine']);
});

test('paths with spaces, quotes and other alphabets', (t) => {
  const odd = process.platform === 'win32' ? 'src/my é file.js' : 'src/my "é" file.js';
  const root = repository(t, { [odd]: 'x\n', 'src/the use.js': 'startEngine();\n' });
  put(root, odd, 'startEngine();\n');
  assert.deepEqual(paths(root), ['src/the use.js']);
});

test('without a project the whole repository is listed, from any folder in it', (t) => {
  const root = repository(t, { 'src/use.js': 'startEngine();\n', 'app/engine.js': 'x\n' });
  put(root, 'app/engine.js', 'startEngine();\n');
  const found = listOf(join(root, 'app'));
  assert.equal(found.root, root);
  assert.deepEqual(
    found.entries.map(({ path }) => path),
    ['src/use.js'],
  );
});

test('with a project, its folder is listed, with its doc paths, from any folder in it', (t) => {
  const root = repository(t, {
    'outside.js': 'startEngine();\n',
    'app/.phaseproof/state.json': '{}',
    'app/.phaseproof/config.json': '{"docPaths":["notes/"]}',
    'app/notes/use.js': 'startEngine();\n',
    'app/src/use.js': 'startEngine();\n',
    'app/src/engine.js': 'x\n',
  });
  put(root, 'app/src/engine.js', 'startEngine();\n');
  put(root, 'outside.js', 'startEngine(outsideName);\n');
  const found = listOf(join(root, 'app/src'));
  assert.equal(found.root, join(root, 'app'));
  assert.deepEqual(
    found.changes.map(({ path }) => path),
    ['src/engine.js'],
  );
  assert.deepEqual(
    found.entries.map(({ path }) => path),
    ['src/use.js'],
  );
});

const baseIn = (root: string, given: string | null = null) => {
  const found = findBase(root, given);
  return found.ok ? `${found.from} ${found.commit}` : found.reason;
};

const commitNext = (root: string, file: string): string => {
  put(root, file, `${file}\n`);
  commitAll(root);
  return git(root, 'rev-parse', 'HEAD').trim();
};

const head = (root: string): string => git(root, 'rev-parse', 'HEAD').trim();

test('the base is where the branch left the first default branch there is', (t) => {
  const root = repository(t, { a: 'a\n' }, 'work');
  assert.equal(baseIn(root), `head ${head(root)}`, 'none of them');
  const refs = [
    'refs/heads/master',
    'refs/heads/main',
    'refs/remotes/origin/master',
    'refs/remotes/origin/main',
    'refs/remotes/origin/other',
  ];
  // Each is made at a later commit than the one before, and wins over it.
  const at = refs.map((ref) => {
    const commit = commitNext(root, `on-${ref.replaceAll('/', '-')}`);
    git(root, 'update-ref', ref, commit);
    return commit;
  });
  commitNext(root, 'last');
  assert.equal(baseIn(root), `branch ${at[3]}`);
  git(root, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/other');
  assert.equal(baseIn(root), `branch ${at[4]}`);
  git(root, 'symbolic-ref', '-d', 'refs/remotes/origin/HEAD');
  for (const [ref, expected] of [
    ['refs/remotes/origin/main', at[2]],
    ['refs/remotes/origin/master', at[1]],
    ['refs/heads/main', at[0]],
  ]) {
    git(root, 'update-ref', '-d', String(ref));
    assert.equal(baseIn(root), `branch ${expected}`);
  }
});

test('a default branch with no shared history falls back to HEAD', (t) => {
  const root = repository(t, { a: 'a\n' }, 'work');
  git(root, 'switch', '-q', '--orphan', 'main');
  commitNext(root, 'b');
  git(root, 'switch', '-q', 'work');
  assert.equal(baseIn(root), `head ${head(root)}`);
});

test('a given base is a commit or refused, and is never an option', (t) => {
  const root = repository(t, { a: 'a\n' });
  const first = head(root);
  commitNext(root, 'b');
  assert.equal(baseIn(root, 'HEAD~1'), `given ${first}`);
  for (const given of ['nothing', '--all', '-q', '', 'HEAD:a']) {
    assert.equal(baseIn(root, given), 'no-base', given);
  }
});

// A project whose current phase 01 has this approval.
const phaseProject = (t: TestContext, approval: (first: string) => object): string => {
  const root = repository(t, { a: 'a\n' });
  const first = head(root);
  commitNext(root, 'b');
  git(root, 'switch', '-q', '-c', 'work');
  commitNext(root, 'c');
  put(root, '.phaseproof/state.json', '{"phase":"01"}');
  put(root, '.phaseproof/approvals/phase-01.json', JSON.stringify(approval(first)));
  return root;
};

test('in an approved phase the base is the one it started on, unless one is given', (t) => {
  const root = phaseProject(t, (first) => ({ base: first }));
  const first = git(root, 'rev-parse', 'HEAD~2').trim();
  const main = git(root, 'rev-parse', 'main').trim();
  assert.equal(baseIn(root), `approval ${first}`);
  assert.equal(baseIn(root, 'main'), `given ${main}`);
  put(root, '.phaseproof/gates/phase-01.json', '{}');
  assert.equal(baseIn(root), `branch ${main}`, 'a phase whose gate passed is over');
});

test('a phase that is not approved uses the branch', (t) => {
  const root = phaseProject(t, (first) => ({ base: first }));
  put(root, '.phaseproof/state.json', '{"phase":"02"}');
  assert.equal(baseIn(root), `branch ${git(root, 'rev-parse', 'main').trim()}`);
});

test('an approval whose base is null or gone is refused, never replaced', (t) => {
  for (const base of [null, 'f'.repeat(40), '--all', 7]) {
    const root = phaseProject(t, () => ({ base }));
    assert.equal(baseIn(root), 'approval-base', String(base));
  }
});

test('the variables git sets for its hooks do not point the list elsewhere', (t) => {
  const other = repository(t, { 'z.js': 'z\n' });
  const root = repository(t, { ...USERS, 'src/engine.js': 'x\n' });
  put(root, 'src/engine.js', 'startEngine();\n');
  setField(process.env, 'GIT_DIR', join(other, '.git'));
  setField(process.env, 'GIT_INDEX_FILE', join(other, '.git/index'));
  try {
    assert.deepEqual(paths(root), ['src/use.js']);
  } finally {
    delete process.env['GIT_DIR'];
    delete process.env['GIT_INDEX_FILE'];
  }
});

test('no git and no commit are told apart, before the base is looked at', (t) => {
  const root = tempProject(t);
  assert.equal(baseIn(root, 'nothing'), 'no-git');
  git(root, 'init', '-q');
  assert.equal(baseIn(root, 'nothing'), 'no-commit');
});

test('git that cannot answer is not "nothing changed"', (t) => {
  const root = repository(t, { a: 'a\n' });
  put(root, '.git/index', 'damaged');
  const found = listAffected(root, null);
  assert.equal(found.ok ? 'listed' : found.reason, 'git-failed');
});

test('hostile files of 1 MB are read in linear time', () => {
  const started = performance.now();
  const lines = [
    `${'\u0301'.repeat(MAX_LINE - 1)}a`,
    'a'.repeat(MAX_LINE),
    ' '.repeat(MAX_LINE),
    '1'.repeat(MAX_LINE),
    '*'.repeat(MAX_LINE),
    'abc '.repeat(MAX_LINE / 4),
  ];
  const hostile = lines.join('\n').repeat(Math.ceil(MAX_BYTES / (6 * MAX_LINE)));
  const many = range(100_000)
    .map((at) => `name${at}x${'q'.repeat(3)}`)
    .join('\n');
  for (const source of [hostile, many]) {
    judgeFile('a.js', text(source.slice(0, MAX_BYTES)), RULES);
    nameChange(edit({ added: source.split('\n') }), text('x'), RULES);
    rank([{ path: 'a.js', lines: firstLines(source, isName) }], new Set(wordsIn(source)));
    linesByPath(`diff --git b/a b/a\n+++ b/a\n@@ -0,0 +1 @@\n+${source}`);
  }
  linesByPath('diff --git x\n'.repeat(100_000));
  assert.ok(performance.now() - started < 20_000);
});
