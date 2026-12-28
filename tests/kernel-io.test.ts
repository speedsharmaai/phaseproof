import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ensureLine,
  exactCase,
  gitHead,
  isDirectory,
  linkedPath,
  readGit,
  readJson,
  readText,
  realOf,
  toProjectPath,
  writeJson,
  writeTarget,
  writeText,
} from '../src/kernel/io';
import { git } from './helpers';
import { textValue } from '../src/kernel';

// The native form, as the code uses: on Windows only that one writes out a short name such as RUNNER~1.
const folder = () => realpathSync.native(mkdtempSync(join(tmpdir(), 'pp-kernel-')));
const canLink = process.platform !== 'win32';

test('files are read, or a fallback or null stands in for one that cannot be', () => {
  const root = folder();
  writeJson(join(root, 'a/b.json'), { x: 1 });
  assert.equal(readFileSync(join(root, 'a/b.json'), 'utf8'), '{\n  "x": 1\n}\n');
  assert.deepEqual(readJson(join(root, 'a/b.json'), 0), { x: 1 });
  writeText(join(root, 'bad.json'), '{');
  assert.equal(readJson(join(root, 'bad.json'), 'fallback'), 'fallback');
  assert.equal(readJson(join(root, 'none'), null), null);
  assert.equal(readText(join(root, 'none')), null);
  assert.equal(isDirectory(join(root, 'a')), true);
  assert.equal(isDirectory(join(root, 'none')), false);
});

test('a line is added once, to a new file or after an unfinished last line', () => {
  const file = join(folder(), 'sub/ignore');
  ensureLine(file, 'x');
  ensureLine(file, 'x');
  assert.equal(readFileSync(file, 'utf8'), 'x\n');
  writeFileSync(file, 'a');
  ensureLine(file, 'x');
  assert.equal(readFileSync(file, 'utf8'), 'a\nx\n');
});

test('nothing is added where the name is a folder', () => {
  const root = folder();
  mkdirSync(join(root, 'dir'));
  ensureLine(join(root, 'dir'), 'x');
  assert.equal(isDirectory(join(root, 'dir')), true);
});

test('a project path uses forward slashes, and outside the project there is none', () => {
  const root = folder();
  assert.equal(toProjectPath(root, join(root, 'a', 'b.js')), 'a/b.js');
  assert.equal(toProjectPath(root, 'a/b.js'), 'a/b.js');
  assert.equal(toProjectPath(root, '../other'), null);
  assert.equal(toProjectPath(root, root), null);
});

test('a write goes to the end of a chain of links', { skip: !canLink }, () => {
  const root = folder();
  writeFileSync(join(root, 'real'), '');
  symlinkSync('real', join(root, 'one'));
  symlinkSync('one', join(root, 'two'));
  assert.equal(writeTarget(root, 'two'), join(root, 'real'));
  assert.equal(writeTarget(root, 'new/file'), join(root, 'new', 'file'));
  symlinkSync('loop', join(root, 'loop'));
  assert.equal(writeTarget(root, 'loop'), join(root, 'loop'));
});

test('a link anywhere on the way is seen', { skip: !canLink }, () => {
  const root = folder();
  mkdirSync(join(root, 'dir'));
  symlinkSync('dir', join(root, 'link'));
  assert.equal(linkedPath(root, 'link/file'), true);
  assert.equal(linkedPath(root, 'dir/file'), false);
  assert.equal(linkedPath(root, 'none/link'), false);
});

test('the case of every part has to be the one on disk', () => {
  const root = folder();
  writeText(join(root, 'Dir/File.js'), '');
  assert.equal(exactCase(root, 'Dir/File.js'), true);
  assert.equal(exactCase(root, 'dir/File.js'), false);
  assert.equal(exactCase(root, 'Dir/none'), false);
  assert.equal(exactCase(root, 'none/File.js'), false);
});

test('what git prints is returned, and null where it fails', () => {
  const root = folder();
  assert.equal(gitHead(root), null);
  git(root, 'init', '-q');
  git(
    root,
    '-c',
    'user.name=a',
    '-c',
    'user.email=a@b',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'x',
  );
  assert.match(textValue(gitHead(root)), /^[0-9a-f]{40}$/);
  assert.equal(readGit(root, ['rev-parse', '--is-inside-work-tree']), 'true');
  assert.equal(readGit(root, ['nonsense']), null);
});

test('a path of 50,000 parts is answered, with what exists followed to where it really is', () => {
  const root = folder();
  const deep = `${'a/'.repeat(50_000)}t.js`;
  assert.equal(writeTarget(root, deep), join(root, deep));
  assert.equal(toProjectPath(root, join(root, deep)), deep);
  assert.equal(toProjectPath(root, `/${deep}`), null);
});

test(
  'a link is followed from where it really is, past a linked folder above it',
  { skip: !canLink },
  () => {
    const root = folder();
    mkdirSync(join(root, 'real/deep'), { recursive: true });
    symlinkSync(join(root, 'real/deep'), join(root, 'alias'));
    symlinkSync('../secret', join(root, 'real/deep/link'));
    assert.equal(writeTarget(root, 'alias/link'), join(root, 'real/secret'));
  },
);

test(
  'a path below a linked folder that does not exist yet is placed below its target',
  { skip: !canLink },
  () => {
    const root = folder();
    mkdirSync(join(root, 'real'));
    symlinkSync(join(root, 'real'), join(root, 'alias'));
    assert.equal(writeTarget(root, 'alias/not/there.js'), join(root, 'real/not/there.js'));
  },
);

test('the real place of a file is null where there is none', () => {
  const root = folder();
  writeText(join(root, 'f'), '');
  assert.equal(realOf(join(root, 'f')), join(root, 'f'));
  assert.equal(realOf(join(root, 'none')), null);
});
