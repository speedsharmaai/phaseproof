import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import {
  attempt,
  canonicalJson,
  deepestResolved,
  endWithNewline,
  foldersAbove,
  foldName,
  isBelow,
  isOneOf,
  isRecord,
  nfc,
  parseJson,
  readOrDefault,
  samePath,
  setField,
  sha256,
  toForwardSlashes,
  textValue,
  toLf,
  visibleText,
} from '../src/kernel';
import { dig } from './guards';

const fail = () => {
  throw new Error('no');
};

test('attempt keeps the error, and readOrDefault gives the fallback instead', () => {
  assert.deepEqual(
    attempt(() => 1),
    { ok: true, value: 1 },
  );
  assert.equal(dig(attempt(fail), 'error', 'message'), 'no');
  assert.equal(
    readOrDefault(() => 1, 2),
    1,
  );
  assert.equal(readOrDefault(fail, 2), 2);
});

test('parseJson reads what JSON.parse reads, and throws where it throws', () => {
  assert.deepEqual(parseJson('{"a":[1]}'), { a: [1] });
  assert.throws(() => parseJson('{'), SyntaxError);
});

test('a record is an object that is not a list and not null', () => {
  assert.equal(isRecord({}), true);
  for (const value of [null, [], 'a', 1, undefined]) assert.equal(isRecord(value), false);
});

test('canonicalJson sorts keys at every depth and leaves missing values as before', () => {
  assert.equal(canonicalJson({ b: [{ d: 1, c: 2 }], a: 'x' }), '{"a":"x","b":[{"c":2,"d":1}]}');
  assert.equal(canonicalJson([undefined, 1]), '[,1]');
  assert.equal(canonicalJson({ a: undefined }), '{"a":undefined}');
  assert.equal(canonicalJson(undefined), undefined);
});

test('sha256 is the hex digest of text or bytes', () => {
  const expected = createHash('sha256').update('a').digest('hex');
  assert.equal(sha256('a'), expected);
  assert.equal(sha256(Buffer.from('a')), expected);
});

test('line endings become LF, and a text with content ends with one', () => {
  assert.equal(toLf('a\r\nb\rc'), 'a\nb\rc');
  assert.equal(endWithNewline(''), '');
  assert.equal(endWithNewline('a'), 'a\n');
  assert.equal(endWithNewline('a\n'), 'a\n');
});

test('names are compared the way a file system that ignores case does', () => {
  assert.equal(nfc('é'), 'é');
  assert.equal(foldName('É'), 'é');
  assert.equal(samePath('Docs/A.md', 'docs/a.md'), true);
  assert.equal(samePath('a', 'b'), false);
});

test('a path is below only when it is relative and does not go up', () => {
  assert.equal(isBelow('a/b'), true);
  for (const path of ['', '..', '../a', '/a']) assert.equal(isBelow(path), false, path);
  assert.equal(toForwardSlashes('a/b'), 'a/b');
});

test('visible text has no code blocks and no comments, closed or not', () => {
  assert.equal(visibleText('a\r\n<!-- b -->c```\nd\n```e'), 'a\nce');
  assert.equal(visibleText('a <!-- never closed'), 'a ');
  assert.equal(visibleText('a ``` never closed'), 'a ');
});

test('a comment made by removing another one is removed too', () => {
  assert.equal(visibleText('a<!<!---->-- b -->c'), 'ac');
});

test('thousands of nested comments are removed without running out of stack', () => {
  const deep = Array.from({ length: 4000 }).reduce((text) => `<!${text}-- z -->`, '<!---->');
  assert.equal(visibleText(`a${deep}b`), 'ab');
});

test('the folders above a path are listed from the root down, however many there are', () => {
  const root = resolve('/');
  assert.deepEqual(foldersAbove(resolve('/a/b c/d')), [root, resolve('/a'), resolve('/a/b c')]);
  assert.deepEqual(foldersAbove(resolve('/a')), [root]);
  assert.deepEqual(foldersAbove(root), []);
  assert.equal(foldersAbove(resolve(`/${'a/'.repeat(50_000)}x`)).length, 50_001);
});

const resolver = (failures: Record<string, string>) => (folder: string) => {
  if (!(folder in failures)) return `real${folder}`;
  const error: NodeJS.ErrnoException = new Error(folder);
  setField(error, 'code', textValue(failures[folder]));
  throw error;
};

test('a folder that may not be opened does not hide the ones below that resolve', () => {
  const folders = ['/', '/share', '/share/proj', '/share/proj/docs'];
  const found = deepestResolved(
    folders,
    resolver({ '/share': 'EPERM', '/share/proj/docs': 'EACCES' }),
  );
  assert.deepEqual(found, { folder: '/share/proj', real: 'real/share/proj' });
  assert.equal(deepestResolved(['/'], resolver({ '/': 'EPERM' })), null);
});

test('the walk down ends where nothing below can resolve', () => {
  for (const code of ['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG', 'ERR_INVALID_ARG_VALUE']) {
    const asked: string[] = [];
    const fail = resolver({ '/a': code });
    const found = deepestResolved(
      ['/', '/a', '/a/b'],
      (folder) => (asked.push(folder), fail(folder)),
    );
    assert.deepEqual(found, { folder: '/', real: 'real/' });
    assert.deepEqual(asked, ['/', '/a']);
  }
});

test('isOneOf tells whether a value is in a list', () => {
  assert.equal(isOneOf(['a'], 'a'), true);
  assert.equal(isOneOf(['a'], 'b'), false);
});

test('a field is set on the object others hold, the way an assignment sets it', () => {
  const held = { runs: 0 };
  const other = held;
  setField(held, 'runs', 2);
  assert.equal(other.runs, 2);
  const map: Record<string, unknown> = {};
  setField(map, '__proto__', { inherited: true });
  assert.equal(map['inherited'], true);
  assert.deepEqual(Object.keys(map), []);
});
