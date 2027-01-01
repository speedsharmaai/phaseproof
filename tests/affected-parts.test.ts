// Phase 17, part by part.
import assert from 'node:assert/strict';
import {
  existsSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
} from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, type TestContext } from 'node:test';
import { codeLines } from '../src/affected/comments';
import { idOf } from '../src/affected/dependents';
import { generatedIn, linesByPath, summaryOf } from '../src/affected/diff';
import { findBase } from '../src/affected/io/base';
import { affectedArgs, affectedRefusal, affectedReport } from '../src/cli/affected-words';
import { run } from '../src/cli/io/pre-tool';
import { parseApproval, readerOf, scopeLine, touchesOf } from '../src/phase';
import { readChangedFiles } from '../src/affected/io/changes';
import { listAffected } from '../src/affected/io/list';
import { judgeFile, MAX_BYTES, MAX_LINE, type Content, type Rules } from '../src/affected/left-out';
import { allNames, nameChange, type Edit } from '../src/affected/names';
import { commonNames, rank, type Scan } from '../src/affected/rank';
import { firstLines, isName, wordsIn } from '../src/affected/words';
import { isTestFile, isTestOrBesideTests } from '../src/gate';
import { isRecord, printable, setField } from '../src/kernel';
import { dependentRulings } from '../src/reviews/rulings';
import {
  cli,
  cliAsync,
  commitAll,
  git,
  gitProject,
  PASS,
  put,
  range,
  tempProject,
} from './helpers';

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
  assert.deepEqual(commonNames(users(30), new Set(['shared'])), []);
  assert.deepEqual(commonNames(users(31), new Set(['shared'])), ['shared']);
});

test('a change whose names are everywhere is not called unused', (t) => {
  const users = range(31).map((at) => [`src/f${at}.js`, 'getUserById();\n'] as const);
  const root = repository(t, { 'src/user.js': 'x\n', ...Object.fromEntries(users) });
  put(root, 'src/user.js', 'getUserById(tenant);\n');
  const { out } = cli(root, 'affected');
  assert.match(out, /^No unchanged file uses a rare name from /);
  assert.match(out, /^Not listed, because more than 30 unchanged files use them: getUserById\. /m);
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

test('a line separator inside a changed line does not start another file', () => {
  const line = 'first\u2028diff --git b/q b/q; second\rdiff --git third';
  const patch = `diff --git b/a.js b/a.js\n--- b/a.js\n+++ b/a.js\n@@ -0,0 +1 @@\n+${line}\n+last\n`;
  assert.deepEqual([...linesByPath(patch)], [['a.js', { added: [line, 'last'], removed: [] }]]);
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

test('a removed side with a long line or over 1 MB of lines gives no names', () => {
  const added = ['addedName();'];
  const long = ['removedName();', 'x'.repeat(MAX_LINE + 1)];
  assert.deepEqual(namesOf({ added, removed: long }), ['addedName']);
  const large = range(300).map(() => `removedName(); ${' '.repeat(4000)}`);
  assert.deepEqual(namesOf({ added, removed: large }), ['addedName']);
  const moved = { kind: 'moved', from: 'src/oldEngine.js', added, removed: long } as const;
  assert.deepEqual(namesOf(moved), ['addedName', 'oldEngine']);
  const within = ['removedName();', 'x '.repeat(MAX_LINE / 2)];
  assert.deepEqual(namesOf({ added, removed: within }), ['addedName', 'removedName']);
});

test('a replaced line of 480,000 combining marks does not hold the list up', (t) => {
  const marks = `a${'\u0301\u0316'.repeat(240_000)}\n`;
  const root = repository(t, { 'src/a.js': marks, 'src/use.js': 'startEngine();\n' });
  put(root, 'src/a.js', 'startEngine();\n');
  const started = performance.now();
  assert.deepEqual(paths(root), ['src/use.js']);
  assert.ok(performance.now() - started < 5000);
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
  assert.deepEqual(namesOf({ kind: 'deleted', path: 'lib/vendor-kit/index.js' }, null), ['vendor']);
  const package_ = { kind: 'moved', path: 'b/__init__.py', from: 'billing/__init__.py' } as const;
  assert.deepEqual(namesOf(package_), ['billing']);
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
  // Git on Windows has its own way to write a path.
  assert.equal(realpathSync.native(found.root), realpathSync.native(root));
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
    `a${'\u0301\u0316'.repeat(MAX_LINE / 2 - 1)}`,
  ];
  const hostile = lines.join('\n').repeat(Math.ceil(MAX_BYTES / (7 * MAX_LINE)));
  const many = range(100_000)
    .map((at) => `name${at}x${'q'.repeat(3)}`)
    .join('\n');
  for (const source of [hostile, many]) {
    judgeFile('a.js', text(source.slice(0, MAX_BYTES)), RULES);
    nameChange(edit({ added: source.split('\n') }), text('x'), RULES);
    nameChange(edit({ removed: source.split('\n') }), text('x'), RULES);
    rank([{ path: 'a.js', lines: firstLines(source, isName) }], new Set(wordsIn(source)));
    linesByPath(`diff --git b/a b/a\n+++ b/a\n@@ -0,0 +1 @@\n+${source}`);
  }
  linesByPath('diff --git x\n'.repeat(100_000));
  assert.ok(performance.now() - started < 20_000);
});

test('a name someone else chose cannot drive the terminal or start a line', () => {
  assert.equal(printable('a\u001b[2Jb\nc\u202ed\u2028'), 'a\\u001b[2Jb\\u000ac\\u202ed\\u2028');
  assert.equal(printable('src/My Files/क\u200dष.js'), 'src/My Files/क\u200dष.js');
});

test('affected takes one base and --all, and nothing else that starts with a dash', () => {
  assert.deepEqual(affectedArgs([]), { base: null, all: false });
  assert.deepEqual(affectedArgs(['--all', 'HEAD~1']), { base: 'HEAD~1', all: true });
  for (const args of [['-p'], ['--output=x'], ['HEAD', 'main'], ['--ALL'], ['-']]) {
    assert.equal(affectedArgs(args), null, args.join(' '));
  }
});

test('a wrong option is refused with the usage line, also outside git', (t) => {
  const root = tempProject(t);
  const refused = cli(root, 'affected', '--stat');
  assert.equal(refused.code, 1);
  assert.equal(refused.err, 'phaseproof: usage: phaseproof affected [base] [--all]');
});

test('each reason for not listing has its own sentence, and what is typed is printed safely', () => {
  const failures = [
    { reason: 'no-git', cause: 'no-repository' },
    { reason: 'no-git', cause: 'no-work-tree' },
    { reason: 'no-git', cause: 'no-program' },
    { reason: 'no-commit' },
    { reason: 'no-base' },
    { reason: 'approval-base' },
  ] as const;
  const said = failures.map((failure) => affectedRefusal(failure, 'x\u001b'));
  assert.equal(new Set(said).size, failures.length);
  assert.equal(said.join('').includes('\u001b'), false);
  const failed = affectedRefusal(
    { reason: 'git-failed', error: new Error('git failed: bad \u001b object\nsecond line') },
    null,
  );
  assert.match(failed, /git failed: bad \\u001b object\).*git status/);
  assert.equal(failed.includes('second line'), false);
});

test('a bare repository and a missing git are not called "not a repository"', (t) => {
  const bare = tempProject(t);
  git(bare, 'init', '-q', '--bare');
  const refused = cli(bare, 'affected');
  assert.equal(refused.code, 1);
  assert.match(refused.err, /bare repository/);
  assert.doesNotMatch(refused.err, /git init|not a git repository/);

  const linked = tempProject(t);
  git(linked, 'init', '-q', '--bare', 'store');
  put(linked, 'work/.git', 'gitdir: ../store\n');
  assert.match(cli(join(linked, 'work'), 'affected').err, /bare repository/);

  const root = repository(t, { a: 'a\n' });
  const { PATH = '' } = process.env;
  setField(process.env, 'PATH', join(root, 'nothing-here'));
  try {
    assert.match(cli(root, 'affected').err, /git is not installed/);
  } finally {
    setField(process.env, 'PATH', PATH);
  }
});

test('a git directory that came with a clone does not start its program', (t) => {
  const source = repository(t, { 'src/a.js': 'a\n' });
  const planted = join(source, 'planted');
  git(source, 'init', '-q', '--bare', 'planted');
  write(planted, { 'wt/a.js': 'a\n', 'refs/keep': '', 'objects/keep': '' });
  git(planted, 'config', 'core.bare', 'false');
  git(planted, 'config', 'core.worktree', 'wt');
  git(planted, 'add', 'a.js');
  git(planted, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'x');
  git(planted, 'config', 'core.fsmonitor', 'echo started >> "$PWD/started"; false');
  commitAll(source);
  const copy = join(tempProject(t), 'copy');
  git(source, 'clone', '-q', pathToFileURL(source).href, copy);
  const { code, err } = cli(join(copy, 'planted'), 'affected');
  assert.equal(code, 1);
  assert.match(err, /no checked-out files here/);
  assert.equal(existsSync(join(copy, 'planted/wt/started')), false);
  // The same folder does start it for a git that is not told.
  git(join(copy, 'planted'), 'status');
  assert.equal(existsSync(join(copy, 'planted/wt/started')), true);
});

test('HEAD~1 is suggested only where there is one', (t) => {
  const root = repository(t, { a: 'a\n' });
  const first = cli(root, 'affected').out;
  assert.match(first, /There is no HEAD~1 yet, because this is the first commit/);
  assert.doesNotMatch(first, /with HEAD~1/);
  commitNext(root, 'b');
  assert.match(cli(root, 'affected').out, /run this again with HEAD~1 at the end/);

  const copy = join(tempProject(t), 'copy');
  git(root, 'clone', '-q', '--depth', '1', pathToFileURL(root).href, copy);
  const shallow = cli(copy, 'affected').out;
  assert.match(shallow, /shallow clone.*git fetch --deepen=1/);
  git(copy, 'fetch', '-q', '--deepen=1');
  assert.doesNotMatch(cli(copy, 'affected').out, /shallow/);
});

test('a project below the top says that it looked at this project only', (t) => {
  const root = repository(t, { 'app/.phaseproof/state.json': '{}', 'app/a.js': 'a\n' });
  put(root, 'sibling.js', 'siblingName\n');
  const { out } = cli(join(root, 'app'), 'affected');
  assert.match(out, /^Nothing in this project changed since /);
});

test('a path with an escape in it is printed safely', () => {
  const report = affectedReport({
    since: { from: 'head', commit: 'a'.repeat(40) },
    asked: { base: null, all: false },
    changed: 1,
    common: [],
    entries: [{ path: 'src/\u001b]0;x\u0007.js', line: 3, names: ['uuid'] }],
    startsAt: null,
    isBelowTop: false,
    lastCommit: 'there',
  });
  assert.equal(report.includes('\u001b'), false);
  assert.match(report, /- src\/\\u001b\]0;x\\u0007\.js:3 {2}uuid/);
});

test('run from a folder below the top, it says where the paths start', async (t) => {
  const root = repository(t, {
    'src/store.js': 'export const saveMessage = 1;\n',
    'src/reader.js': 'export const read = saveMessage;\n',
  });
  put(root, 'src/store.js', 'export const saveMessage = 2;\n');
  const below = await cliAsync(join(root, 'src'), 'affected');
  assert.equal(below.code, 0, below.err);
  assert.match(below.out, /^Paths start at .*, not at the folder you are in\.\n/);
  assert.match(below.out, /- src\/reader\.js:1 {2}saveMessage/);
  const top = await cliAsync(root, 'affected');
  assert.equal(top.out.includes('Paths start'), false);
});

// Phase 17, section 3: the `**Touches:**` line at an edit and at the approval.
const SCOPE = 'phases/phase-01-auth/scope.md';
const APPROVAL = '.phaseproof/approvals/phase-01.json';
const VENDORS = '**Touches:** src/vendors/';
const NOT_ON_WINDOWS = { skip: process.platform === 'win32' };

const planned = (t: TestContext, lines: string, files: Files = {}): string => {
  const root = gitProject(t);
  write(root, {
    'src/vendors/alpha.js': 'export const alpha = 1;\n',
    'src/read.js': 'export const read = 1;\n',
    ...files,
    [SCOPE]: `# Phase 01\n\n${lines}\n`,
  });
  commitAll(root);
  return root;
};

const approved = (t: TestContext, lines: string, files: Files = {}): string => {
  const root = planned(t, lines, files);
  const done = cli(root, 'approve', '01');
  assert.equal(done.code, 0, done.err);
  return root;
};

const approvalOf = (root: string): Record<string, unknown> => {
  const raw: unknown = JSON.parse(readFileSync(join(root, APPROVAL), 'utf8'));
  assert.ok(isRecord(raw));
  return { ...raw };
};

// Gemini answers a refusal on stderr, the others in the text.
const send = (root: string, host: string, message: object): string => {
  const answer = run(JSON.stringify({ cwd: root, ...message }), '', host);
  return `${answer.text}${answer.err ?? ''}`;
};

const claudeWrite = (root: string, file: string): string =>
  send(root, 'claude', {
    hook_event_name: 'PreToolUse',
    tool_name: 'Write',
    tool_input: { file_path: `${root}/${file}`, content: 'x\n' },
  });

const codexPatch = (root: string, ...lines: readonly string[]): string =>
  send(root, 'codex', {
    hook_event_name: 'PreToolUse',
    tool_name: 'apply_patch',
    tool_input: { command: ['*** Begin Patch', ...lines, '*** End Patch'].join('\n') },
  });

const isRefused = (answer: string): boolean => /not covered by the \*\*Touches:\*\*/.test(answer);

const everyHost: Readonly<Record<string, (root: string, file: string) => string>> = {
  claude: claudeWrite,
  codex: (root, file) => codexPatch(root, `*** Add File: ${file}`, '+x'),
  copilot: (root, file) =>
    send(root, 'copilot', {
      toolName: 'create',
      toolArgs: JSON.stringify({ path: join(root, file), file_text: 'x\n' }),
    }),
  gemini: (root, file) =>
    send(root, 'gemini', {
      hook_event_name: 'BeforeTool',
      tool_name: 'write_file',
      tool_input: { file_path: join(root, file), content: 'x\n' },
    }),
  antigravity: (root, file) =>
    send(root, 'antigravity', {
      hookEventName: 'PreToolUse',
      toolCall: { id: 'c1', name: 'write_file', args: { Path: join(root, file), Content: 'x\n' } },
    }),
};

test('every host refuses the same edit outside Touches, and lets one inside through', (t) => {
  const root = approved(t, VENDORS);
  for (const [host, edit] of Object.entries(everyHost)) {
    assert.ok(isRefused(edit(root, 'src/read.js')), `${host}: ${edit(root, 'src/read.js')}`);
    assert.equal(isRefused(edit(root, 'src/vendors/beta.js')), false, host);
  }
  const inside = '*** Update File: src/vendors/alpha.js';
  assert.ok(isRefused(codexPatch(root, inside, '*** Delete File: src/read.js')));
  assert.ok(isRefused(codexPatch(root, inside, '*** Move to: src/moved.js')));
  assert.equal(isRefused(codexPatch(root, inside, '*** Move to: src/vendors/moved.js')), false);
});

test('the refusal names the file and what to do, for a full and a quick approval', (t) => {
  const full = claudeWrite(approved(t, VENDORS), 'src/read.js');
  assert.match(full, /src\/read\.js .*owner.*docs reviewed again.*approve 01\./);
  const root = planned(t, VENDORS);
  const quick = cli(root, 'approve', '01', '--quick');
  assert.equal(quick.code, 0, quick.err);
  assert.match(quick.out, /Touches, .*src\/vendors\//);
  const refused = claudeWrite(root, 'src/read.js');
  assert.match(refused, /approve 01 --quick again/);
  assert.equal(refused.includes('docs reviewed'), false);
});

test(
  'the path judged is the one the write would reach: links, dots, case and Unicode',
  NOT_ON_WINDOWS,
  (t) => {
    const root = approved(t, '**Touches:** src/vendörs/, src/vendors/', {
      'src/vendörs/a.js': 'a\n',
      'test/keep.js': 'k\n',
    });
    symlinkSync('../read.js', join(root, 'src/vendors/out.js'));
    symlinkSync('..', join(root, 'src/vendors/up'));
    symlinkSync('../src/read.js', join(root, 'test/link.js'));
    symlinkSync('vendors/alpha.js', join(root, 'src/in.js'));
    for (const file of [
      'src/vendors/out.js',
      'src/vendors/up/read.js',
      'src/vendors/up/new.js',
      'src/vendors/../read.js',
      'test/link.js',
    ]) {
      assert.ok(isRefused(claudeWrite(root, file)), file);
    }
    for (const file of [
      'src/in.js',
      'SRC/Vendors/beta.js',
      'src/vendo\u0308rs/b.js',
      'src/x/../vendors/c.js',
    ]) {
      assert.equal(isRefused(claudeWrite(root, file)), false, file);
    }
  },
);

test('a locked test stays closed inside Touches, and sim/ keeps its rule with proof only', (t) => {
  const lines = '**Touches:** src/vendors/, checks/\n\n**Locked tests:** checks/lock.test.js';
  const root = approved(t, lines, { 'checks/lock.test.js': 'x\n' });
  assert.match(claudeWrite(root, 'checks/lock.test.js'), /locked test/);
  assert.ok(isRefused(claudeWrite(root, 'sim/sim.json')), 'ordinary code without proof');
  const proof = planned(t, `${VENDORS}\n\n**Proof:** required`);
  put(proof, APPROVAL, '{}');
  assert.match(claudeWrite(proof, 'sim/sim.json'), /signed with phase 01/);
});

test('the approval holds the lines as the gate will read them', (t) => {
  const root = approved(
    t,
    '**Touches:**\r\n- `src/vendors`\r\n- ./src/new.js\r\n- lib/\r\n- **/*.sql\r\n\r\n' +
      '**Used by:**\r\n- `src/read.js` (old, unused)\r\n- src/vendors/alpha.js ()',
  );
  assert.deepEqual(approvalOf(root)['touches'], ['src/vendors/', 'src/new.js', 'lib/', '**/*.sql']);
  assert.deepEqual(approvalOf(root)['usedBy'], [
    { path: 'src/read.js', reason: 'old, unused' },
    { path: 'src/vendors/alpha.js', reason: null },
  ]);
});

test('approve prints both lists and says how a path that is not there is read', (t) => {
  const root = planned(t, '**Touches:** src/new, lib/, src/*.js\n\n**Used by:** none');
  const done = cli(root, 'approve', '01');
  assert.equal(done.code, 0, done.err);
  assert.match(done.out, /src\/new does not exist yet, so it is read as one file/);
  assert.equal(/lib\/ does not exist|\*\.js does not exist/.test(done.out), false);
  assert.match(done.out, /Used by: none/);
  assert.deepEqual(approvalOf(root)['usedBy'], []);
});

test('a scope with neither line is signed with neither key', (t) => {
  const record = approvalOf(approved(t, '**Goal:** ids'));
  assert.equal('touches' in record || 'usedBy' in record, false);
});

const answerTo = (t: TestContext, lines: string): { code: number; err: string } => {
  const root = planned(t, lines);
  const done = cli(root, 'approve', '01');
  assert.equal(existsSync(join(root, APPROVAL)), done.code === 0, 'a refusal writes nothing');
  return done;
};

test('approve refuses what would not mean what it says', (t) => {
  const refusals: readonly (readonly [string, RegExp])[] = [
    ['**Touches:**', /empty or says none/],
    ['**Touches:** none', /empty or says none/],
    ['**Touches:** src/, any', /mixes/],
    ['**Touches:** .', /the whole project/],
    ['**Touches:** src/..', /the whole project/],
    ['**Touches:** src/, .', /mixes/],
    ['**Used by:** src/read.js (x', /bracket that is not closed/],
    ['**Used by:**\n- src/read.js (x', /bracket is not closed/],
    ['**Used by:**', /is empty/],
    ['**Used by:** src/gone.js (old)', /src\/gone\.js.*not a file/],
    ['**Used by:** ../outside.js (x)', /outside this project/],
    ['**Used by:** src/vendors (x)', /is a folder/],
    ['**Used by:** src/vendors/ (x)', /is a folder/],
    ['**Used by:** src/*.js (x)', /is a pattern/],
    [`${VENDORS}\n\n**Used by:** src/read.js`, /does not cover/],
    ['**Used by:** src/read.js (old, unused)', /own bullet/],
    ['**Used by:**\n- src/read.js\n\n- src/vendors/alpha.js', /would not be read/],
    ['**Used by:**\n- src/read.js (a long\n  reason)', /would not be read/],
    ['**Used by:**\n- src/read.js\nand src/vendors/alpha.js\n- x.js', /would not be read/],
    ['**Used by:** src/read.js\n- src/vendors/alpha.js', /would not be read/],
    ['**Used by:** src/read.js\n\n- src/vendors/alpha.js', /would not be read/],
    ['**Used by:** src/read.js,\n  src/vendors/alpha.js', /would not be read/],
    ['**Touches:**\n- src/\n\n- lib/', /would not be read/],
  ];
  for (const [lines, reason] of refusals) {
    const done = answerTo(t, lines);
    assert.equal(done.code, 1, lines);
    assert.match(done.err, reason, lines);
  }
});

test('approve takes the honest twin of each', (t) => {
  for (const lines of [
    '**Touches:** any',
    '**Used by:** src/read.js',
    '**Touches:** any\n\n**Used by:** src/read.js',
    `${VENDORS}\n\n**Used by:** src/read.js (only reads)`,
    '**Used by:** src/vendors/alpha.js, src/read.js (only reads)',
    '**Used by:**\n\n- src/read.js\n- src/vendors/alpha.js\n\nWhy:\n\n- history',
    '**Used by:**\n- src/read.js\n\n**Goal:** ids\n\n**Used by:**\n- src/vendors/alpha.js',
    '**Used by:** none\n\n- left for later',
    '**Used by:** src/read.js\n**Goal:** ids',
    '**Used by:**\n- src/read.js (used for 1) ids 2) names)',
  ]) {
    const done = answerTo(t, lines);
    assert.equal(done.code, 0, `${lines}\n${done.err}`);
  }
});

test('a phase that moved a dependent file can be approved again, a new base cannot', (t) => {
  const root = approved(t, '**Used by:** src/read.js');
  renameSync(join(root, 'src/read.js'), join(root, 'src/reader.js'));
  commitAll(root);
  const again = cli(root, 'approve', '01');
  assert.equal(again.code, 0, again.err);
  assert.match(cli(root, 'approve', '01', '--new-base').err, /src\/read\.js.*not a file/);
});

test('an approval without the keys, as 1.0.6 wrote it, allows what it always did', (t) => {
  const root = approved(t, `${VENDORS}\n\n**Used by:** none`);
  assert.ok(isRefused(claudeWrite(root, 'src/read.js')));
  const older = Object.fromEntries(
    Object.entries(approvalOf(root)).filter(([key]) => key !== 'touches' && key !== 'usedBy'),
  );
  put(root, APPROVAL, JSON.stringify(older));
  assert.equal(claudeWrite(root, 'src/read.js'), '');
});

test('touches or usedBy in another shape makes the approval damaged, which closes code', (t) => {
  const root = approved(t, `${VENDORS}\n\n**Used by:** none`);
  const record = approvalOf(root);
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  const bad = [
    { touches: [] },
    { touches: 'all' },
    { touches: null },
    { touches: [1] },
    { usedBy: 'none' },
    { usedBy: [{ path: 'a.js' }] },
    { usedBy: [{ path: '', reason: null }] },
  ];
  for (const change of bad) {
    assert.equal(parseApproval({ ...record, ...change }), null, JSON.stringify(change));
  }
  put(root, APPROVAL, JSON.stringify({ ...record, touches: 'all' }));
  assert.match(claudeWrite(root, 'src/vendors/a.js'), /cannot be read, so code stays closed/);
  assert.equal(cli(root, 'gate', '01').code, 1);
  assert.equal(touchesOf(parseApproval({ ...record, touches: 'any' })), 'any');
});

test('a line is read apart from its reason, and a missing line is not an empty one', () => {
  assert.deepEqual(readerOf('`./src/a.js` (reads (old) ids)'), {
    path: 'src/a.js',
    reason: 'reads (old) ids',
  });
  assert.deepEqual(readerOf('app/(auth)/page.tsx'), {
    path: 'app/(auth)/page.tsx',
    reason: null,
  });
  assert.equal(scopeLine('# Phase\n', 'Touches'), null);
  assert.deepEqual(scopeLine('**Touches:**\n', 'Touches'), {
    items: [],
    isInline: false,
    isDropping: false,
  });
  const hidden = scopeLine('<!-- **Touches:** src/ -->\n```\n**Touches:** a\n```\n', 'Touches');
  assert.equal(hidden, null);
});

test('a file outside a project below the top of the repository is not a dependent file', (t) => {
  const top = repository(t, {
    'other/x.js': 'x\n',
    'sub/src/read.js': 'r\n',
  });
  const root = join(top, 'sub');
  assert.equal(cli(root, 'init', '--check', 'node -e "process.exit(0)"').code, 0);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  put(root, SCOPE, '**Used by:** ../other/x.js (x)\n');
  commitAll(top);
  assert.match(cli(root, 'approve', '01').err, /outside this project/);
  put(root, SCOPE, '**Used by:** src/read.js\n');
  assert.equal(cli(root, 'approve', '01').code, 0);
  renameSync(join(root, 'src/read.js'), join(root, 'src/reader.js'));
  commitAll(top);
  const again = cli(root, 'approve', '01');
  assert.equal(again.code, 0, again.err);
});

test('a commit that is not there is not answered with one that may not be there either', async (t) => {
  const root = repository(t, { 'src/a.js': 'a\n' });
  const refused = await cliAsync(root, 'affected', 'HEAD~1');
  assert.equal(refused.code, 1);
  assert.match(refused.err, /no commit called "HEAD~1".*git log --oneline/);
  assert.equal(refused.err.includes('such as HEAD~1'), false);
});

test('approving over a damaged record starts the comparison again, as it says', (t) => {
  const root = approved(t, VENDORS);
  put(root, APPROVAL, JSON.stringify({ ...approvalOf(root), touches: 'all' }));
  put(root, 'src/vendors/later.js', 'l\n');
  commitAll(root);
  const again = cli(root, 'approve', '01');
  assert.equal(again.code, 0, again.err);
  assert.match(again.out, /earlier approval could not be read/);
  assert.equal(approvalOf(root)['base'], git(root, 'rev-parse', 'HEAD').trim());
});

const NESTED = {
  'app/.phaseproof/state.json': '{}',
  'app/src/store.js': 'export const saveMessage = 1;\n',
  'app/src/reader.js': 'export const read = saveMessage;\n',
  'app/assets/a.bin': 'a\0b',
};

const appChanges = (root: string) =>
  readChangedFiles(join(root, 'app'), 'HEAD').map(({ kind, path }) => `${kind} ${path}`);

test('in a project below the top, a changed binary does not stop the list', (t) => {
  const root = repository(t, NESTED);
  put(root, 'app/assets/a.bin', 'x\0yz');
  put(root, 'app/src/store.js', 'export const saveMessage = 2;\n');
  assert.deepEqual(appChanges(root), ['changed assets/a.bin', 'changed src/store.js']);
  assert.deepEqual(
    listOf(join(root, 'app')).entries.map(({ path }) => path),
    ['src/reader.js'],
  );
});

test('the file at the same path from the top never stands in for one of the project', (t) => {
  const root = repository(t, { ...NESTED, 'assets/a.bin': 'a\0b' });
  put(root, 'app/assets/a.bin', 'x\0yz');
  assert.deepEqual(appChanges(root), ['changed assets/a.bin']);
});

test('a touched file with an odd name is hashed, not refused', NOT_ON_WINDOWS, (t) => {
  const odd = ['"q".bin', 'a\\b.bin', 'n\nl.bin', 'r\r', ' space.bin'];
  const root = repository(t, Object.fromEntries(odd.map((name) => [name, `a\0${name}`])));
  const later = new Date(Date.now() + 60_000);
  for (const name of odd) utimesSync(join(root, name), later, later);
  assert.deepEqual(readChangedFiles(root, 'HEAD'), []);
  put(root, '"q".bin', 'changed\0');
  assert.deepEqual(
    readChangedFiles(root, 'HEAD').map(({ path }) => path),
    ['"q".bin'],
  );
});

test('a touched file below the top is compared with the attributes of its own folder', (t) => {
  const big = `${'line\r\n'.repeat(3)}`;
  const root = repository(t, { 'app/.phaseproof/state.json': '{}' });
  write(root, { '.gitattributes': 'app/**/*.bin text eol=crlf\n', 'app/d/x.bin': big });
  commitAll(root);
  const later = new Date(Date.now() + 60_000);
  utimesSync(join(root, 'app/d/x.bin'), later, later);
  assert.deepEqual(appChanges(root), []);
});

const edits = (root: string, files: readonly string[]): readonly boolean[] =>
  files.map((file) => isRefused(claudeWrite(root, file)));

test('a pattern that ends in a slash is signed as every file below it', (t) => {
  const root = planned(t, '**Touches:** packages/*/src/, apps/*/', { 'apps/a/x.js': 'x\n' });
  const done = cli(root, 'approve', '01');
  assert.equal(done.code, 0, done.err);
  assert.deepEqual(approvalOf(root)['touches'], ['packages/*/src/**', 'apps/*/**/*']);
  assert.match(done.out, /packages\/\*\/src\/\*\*/);
  const inside = ['packages/x/src/a.js', 'packages/x/src/b/c/d.js', 'apps/a/new.js'];
  assert.deepEqual(edits(root, inside), [false, false, false]);
  assert.deepEqual(edits(root, ['packages/x/a.js', 'apps/loose.js']), [true, true]);
});

test('one bullet with several paths is refused, and a name with a comma is not split', (t) => {
  const two = [
    '**Touches:**\n- src/, lib/',
    '**Touches:**\n- src/*.js, lib/',
    '**Used by:**\n- src/read.js, src/vendors/alpha.js',
    '**Used by:**\n- src/read.js (old), src/vendors/alpha.js (new)',
    '**Used by:**\n- src/read.js (old), src/vendors/alpha.js',
  ];
  for (const lines of two) {
    const done = answerTo(t, lines);
    assert.equal(done.code, 1, lines);
    assert.match(done.err, /give each its own bullet/, lines);
  }
  const files = { 'src/a, b.js': 'x\n', 'lib, old/x.js': 'x\n' };
  const root = approved(
    t,
    '**Touches:**\n- src/a, b.js\n- lib, old/\n\n**Used by:**\n- src/a, b.js',
    files,
  );
  assert.deepEqual(approvalOf(root)['touches'], ['src/a, b.js', 'lib, old/']);
});

test('a path is signed normalised, and one outside the project is refused', (t) => {
  const root = approved(t, '**Touches:** src//new/, ./src/./read.js, src//*.sql');
  assert.deepEqual(approvalOf(root)['touches'], ['src/new/', 'src/read.js', 'src/*.sql']);
  for (const written of ['../x/', '/', '/etc/hosts', '../*/x', '/etc/*.conf', 'src/*/../../x']) {
    const done = answerTo(t, `**Touches:** ${written}`);
    assert.equal(done.code, 1, written);
    assert.match(done.err, /outside this project/, written);
  }
});

test('a link is signed as the path a write reaches, on both lines', NOT_ON_WINDOWS, (t) => {
  const root = planned(t, '**Goal:** x', { 'real/a.js': 'a\n' });
  symlinkSync('real', join(root, 'link'));
  symlinkSync('../real/a.js', join(root, 'src/one.js'));
  put(
    root,
    SCOPE,
    '**Touches:** link/, link/new/, link/*.ts, src/one.js\n\n**Used by:** src/one.js, real/a.js',
  );
  commitAll(root);
  const done = cli(root, 'approve', '01');
  assert.equal(done.code, 0, done.err);
  const signed = ['real/', 'real/new/', 'real/*.ts', 'real/a.js'];
  assert.deepEqual(approvalOf(root)['touches'], signed);
  assert.deepEqual(approvalOf(root)['usedBy'], [
    { path: 'real/a.js', reason: null },
    { path: 'real/a.js', reason: null },
  ]);
  assert.equal(cli(root, 'affected').out.split('] real/a.js').length, 2, 'listed once');
  assert.deepEqual(edits(root, ['link/a.js']), [false]);

  const far = tempProject(t);
  symlinkSync(far, join(root, 'away'));
  for (const line of ['**Touches:** away/', '**Used by:** away (x)']) {
    put(root, SCOPE, line);
    assert.match(cli(root, 'approve', '01', '--quick').err, /outside this project/, line);
  }
});

test('a file written in another letter case or Unicode form is signed as it is called', (t) => {
  const root = planned(t, '**Goal:** x', { 'src/Reader.js': 'r\n', 'src/caf\u00e9.js': 'c\n' });
  const isCaseBlind = existsSync(join(root, 'src/READER.js'));
  const isFormBlind = existsSync(join(root, 'src/cafe\u0301.js'));
  if (!isCaseBlind || !isFormBlind) return t.skip('this file system tells the spellings apart');
  put(
    root,
    SCOPE,
    '**Touches:** SRC/reader.js\n\n**Used by:** src/reader.js, src/cafe\u0301.js (x)',
  );
  commitAll(root);
  assert.equal(cli(root, 'approve', '01').code, 0);
  assert.deepEqual(approvalOf(root)['touches'], ['src/Reader.js']);
  put(root, 'src/Reader.js', 'changed\n');
  put(root, 'src/caf\u00e9.js', 'changed\n');
  const { out } = cli(root, 'affected');
  assert.equal(out.match(/reader\.js/gi)?.length, 1, out);
  assert.equal(out.match(/caf.{1,2}\.js/g)?.length, 1, out);
});

test('a Touches or Used by line that is not read is refused, not passed over', (t) => {
  for (const lines of [
    '- **Touches:** src/',
    '**Touches**: src/',
    '  **Touches:** src/',
    '1. **touches:** src/',
    '## **Used by:** src/read.js',
    '**Used by** : src/read.js',
    `${VENDORS}\n\n- **Used by:** src/read.js`,
  ]) {
    const done = answerTo(t, lines);
    assert.equal(done.code, 1, lines);
    assert.match(done.err, /at the start of its own line as \*\*(Touches|Used by):\*\*/, lines);
  }
  for (const lines of [
    `${VENDORS}\n\n## Decisions\n\n- **Touches:** is the limit`,
    '<!-- - **Touches:** src/ -->\n```\n- **Used by:** x\n```',
    '| **Touches:** | the limit |\n\nThe **Used by:** line, and - `**Touches:**` too.',
  ]) {
    const done = answerTo(t, lines);
    assert.equal(done.code, 0, `${lines}\n${done.err}`);
  }
});

test('real reviews of the vendor example are read as they were written', () => {
  for (const at of [1, 2, 3]) {
    const review = readFileSync(`tests/fixtures/affected/review-${at}.md`, 'utf8');
    const said = dependentRulings(review);
    assert.equal(said.size, 7, `review ${at}`);
    const broken = [...said].filter(([, word]) => word === 'broken').map(([id]) => id);
    assert.deepEqual(broken, [idOf('src/messages/mark-as-read.js')], `review ${at}`);
  }
});
