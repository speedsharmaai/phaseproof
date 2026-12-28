// The stack map's passes over the files of a project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { folderOf } from '../src/stack/folders';
import { readCode } from '../src/stack/io/code';
import { sortFile, type Sorted } from '../src/stack/io/config-files';
import { followIncludes } from '../src/stack/io/includes';
import { readFileText } from '../src/stack/io/read-file';
import { RootUnreadable, walk, type File } from '../src/stack/io/walk';
import { declaring } from '../src/stack/sources/declared';
import { isInsidePath } from '../src/stack/stale';
import { put, tempProject } from './helpers';
import { field, textValue } from '../src/kernel';
import type { ConfigFinding, ManifestFile } from '../src/stack/findings';
import type { Dependency } from '../src/stack/readers/read';
import type { Ecosystem } from '../src/stack/table';
import { last } from './guards';

const dep = (pkg: string, line = 1): Dependency => ({ pkg, line });
const manifest = (
  folder: string,
  deps: readonly Dependency[],
  more: Partial<ManifestFile> = {},
): ManifestFile => ({
  file: folder === '.' ? 'package.json' : `${folder}/package.json`,
  folder,
  name: null,
  ecosystem: 'npm',
  deps,
  ...more,
});

const findingOf = (sorted: Sorted | undefined): ConfigFinding => {
  assert.ok(sorted?.kind === 'config', `not a configuration file: ${sorted?.kind}`);
  return sorted.finding;
};

test('a saved path stays inside the project', () => {
  assert.equal(isInsidePath('a/b'), true);
  for (const path of ['', '/a', 'C:\\a', 'a/../b', 'a\\..\\b', 1])
    assert.equal(isInsidePath(path), false, String(path));
});

test('the walk sorts files, skips folders by name, and does not follow links', (t) => {
  const root = tempProject(t);
  put(root, 'b/a.ts');
  put(root, 'a.ts');
  put(root, 'node_modules/x.ts');
  put(root, '.git/x');
  put(root, 'big.yaml', '#'.repeat(1_048_577));
  put(root, 'big.py', '#'.repeat(1_048_577));
  symlinkSync('a.ts', join(root, 'link'));
  const walked = walk(root);
  assert.deepEqual(
    walked.files.map((each) => each.rel),
    ['a.ts', 'b/a.ts'],
  );
  assert.deepEqual([...walked.skipped], ['node_modules']);
  assert.deepEqual(walked.links, ['link']);
  assert.deepEqual(walked.big, ['big.yaml']);
  assert.deepEqual(walked.bigSources, [{ rel: 'big.py', ecosystem: 'pip' }]);
  assert.throws(
    () => walk(join(root, 'nowhere')),
    (error) => error instanceof RootUnreadable && error.message === 'ENOENT',
  );
});

test('a file is read as text, or says why not', (t) => {
  const root = tempProject(t);
  put(root, 'crlf', 'a\r\nb');
  put(root, 'binary', 'a\0');
  assert.deepEqual(readFileText(join(root, 'crlf')), { ok: true, text: 'a\nb' });
  assert.match(textValue(field(readFileText(join(root, 'binary')), 'reason')), /^it looks binary/);
  assert.equal(field(readFileText(join(root, 'no')), 'reason'), 'the file could not be opened');
});

test('includes are followed inside the project only', (t) => {
  const root = tempProject(t);
  put(root, 'req/base.txt', 'redis\n-r ../req/base.txt\n-r more.txt\n');
  put(root, 'req/more.txt', 'stripe\n');
  put(root, 'req/bin.txt', '\0');
  const include = (path: string, line = 1, more = {}) => ({ path, line, ...more });
  const followed = followIncludes(root, 'requirements.txt', [
    include('req/base.txt'),
    include('../x.txt', 2),
    include('/etc/x', 3),
    include('app.env', 4),
    include('gone.txt', 5),
    include('req/bin.txt', 6),
    include('c.txt', 7, { constraint: true }),
    include('requirements.txt', 8),
  ]);
  assert.deepEqual(
    followed.deps.map((each) => `${each.file}:${each.pkg}`),
    ['req/base.txt:redis', 'req/more.txt:stripe'],
  );
  assert.deepEqual(followed.inputs, ['req/base.txt', 'req/more.txt']);
  assert.deepEqual(
    followed.unread.map((each) => textValue(field(each, 'reason')).slice(0, 40)),
    [
      'line 2: an included file outside the pro',
      'line 3: an included file outside the pro',
      'line 4: include points at an env file, n',
      'line 5: an included file that is missing',
      'it looks binary, or it is in an encoding',
    ],
  );
  const chain = Array.from({ length: 7 }, (_, i) => put(root, `d${i}.txt`, `-r d${i + 1}.txt\n`));
  assert.equal(chain.length, 7);
  assert.match(
    textValue(field(followIncludes(root, 'r.txt', [include('d0.txt')]).unread[0], 'reason')),
    /nested more than 5 deep/,
  );
  const many = followIncludes(
    root,
    'r.txt',
    Array.from({ length: 51 }, () => include('req/more.txt')),
  );
  assert.equal(field(many.unread[0], 'reason'), 'more than 50 includes, the rest not followed');
});

test('each file of the walk is configuration, source, unrecognised or nothing', (t) => {
  const root = tempProject(t);
  const file = (rel: string, text = '') => ({
    rel,
    abs: put(root, rel, text),
    name: last(rel.split('/')),
  });
  const kinds = (each: File) => sortFile(root, each).map((sorted) => sorted.kind);
  assert.deepEqual(kinds(file('a/b.ts')), ['source']);
  assert.deepEqual(kinds(file('tests/b.ts')), []);
  assert.deepEqual(kinds(file('requirements-dev.txt')), []);
  assert.deepEqual(kinds(file('Cargo.toml')), ['unrecognised']);
  assert.equal(
    field(findingOf(sortFile(root, file('openapi.json'))[0]).unread[0], 'reason'),
    'JSON specs are not read, only YAML ones',
  );
  put(root, 'more.txt', 'stripe\n');
  const [requirements] = sortFile(root, file('requirements.txt', '-r more.txt\nredis\n'));
  const finding = findingOf(requirements);
  assert.ok(finding.holding?.kind === 'manifest');
  assert.deepEqual(
    finding.holding.manifest.deps.map((each) => each.pkg),
    ['redis', 'stripe'],
  );
  assert.deepEqual(finding.inputs, ['requirements.txt', 'more.txt']);
});

test('the source pass reads only the files that can still tell something', (t) => {
  const root = tempProject(t);
  const source = (rel: string, text: string, ecosystem: Ecosystem = 'npm') => ({
    rel,
    file: rel,
    folder: folderOf(rel),
    ecosystem,
    abs: put(root, rel, text),
  });
  const found = declaring([manifest('.', [dep('pg')])]);
  const sources = [source('a.ts', "import 'pg'"), source('b.ts', "import 'pg'")];
  const read = readCode({ declaring: found, keys: [], sources, bigSources: [] });
  assert.equal(read.filesRead, 1);
  const broken = readCode({
    declaring: found,
    keys: [],
    sources: [source('c.ts', '\0')],
    bigSources: [],
  });
  assert.equal(broken.seen.unchecked.size, 1);
  assert.equal(broken.unread[0]?.file, 'c.ts');
  const big = readCode({
    declaring: found,
    keys: [],
    sources: [],
    bigSources: [{ rel: 'd.ts', ecosystem: 'npm' }],
  });
  assert.equal(big.seen.unchecked.size, 1);
  const gems = declaring([manifest('.', [dep('pg')], { ecosystem: 'gem', file: 'Gemfile' })]);
  const rails = readCode({
    declaring: gems,
    keys: [],
    sources: [source('config/application.rb', 'Bundler.require', 'gem')],
    bigSources: [],
  });
  assert.equal(rails.seen.bundled.size, 1);
});
