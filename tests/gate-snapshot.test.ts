// The shell report's logic, on values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { blobHashes } from '../src/gate/blobs';
import { statusPaths } from '../src/gate/git-output';
import {
  codePaths,
  isExpired,
  isSame,
  isSnapshotName,
  MAX_HASHED_BYTES,
  recordedEntry,
  snapshotName,
  withinBudget,
} from '../src/gate/snapshot';
import { describeViolation, ownerNotice } from '../src/hosts/report-words';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

test('files are compared by content where both have it, else by size and time', () => {
  const file = (rest: object) => ({ kind: 'file', ...rest });
  assert.ok(isSame(file({ hash: 'a' }), file({ hash: 'a', size: 9 })));
  assert.ok(!isSame(file({ hash: 'a' }), file({ hash: 'b' })));
  assert.ok(isSame(file({ size: 1, mtime: 2 }), file({ size: 1, mtime: 2 })));
  assert.ok(!isSame(file({ size: 1, mtime: 2 }), file({ size: 1, mtime: 3 })));
  assert.ok(!isSame(file({ hash: 'a' }), { kind: 'gone' }));
  assert.ok(!isSame({ kind: 'link', target: 'a' }, { kind: 'link', target: 'b' }));
  assert.ok(isSame({ kind: 'gone' }, { kind: 'gone' }));
});

test('a stored entry is filed under what it names, and only an empty one is refused', () => {
  assert.deepEqual(recordedEntry({ rel: 'a', kind: 'gone' }), ['a', { rel: 'a', kind: 'gone' }]);
  assert.deepEqual(recordedEntry({ rel: 5 }), [5, { rel: 5 }]);
  for (const bad of [5, 'x', ['a'], false]) assert.deepEqual(recordedEntry(bad), [undefined, {}]);
  for (const bad of [null, undefined]) assert.throws(() => recordedEntry(bad), /is empty/);
});

test('paths of the repository are kept when they are code inside the project', () => {
  const repo = { top: '/r', prefix: 'app/', head: null };
  const paths = [
    'app/src/a.js',
    'app/src/a.js',
    'other/b.js',
    'app/docs/x',
    'app/README.md',
    'app/.phaseproof/x',
    'app/vendor/',
    'app/',
  ];
  assert.deepEqual(codePaths(repo, ['docs/'], paths), ['src/a.js', 'vendor']);
});

test('a status line names one path, a rename two', () => {
  assert.deepEqual(statusPaths(' M a\0?? b b\0R  new\0old\0 C copy\0from\0'), [
    'a',
    'b b',
    'new',
    'old',
    'copy',
    'from',
  ]);
  assert.deepEqual(statusPaths('R  new\0'), ['new', '']);
});

test('files are hashed in order while they fit, and never a large one', () => {
  const files = [
    { path: 'a', size: 6 },
    { path: 'big', size: MAX_HASHED_BYTES + 1 },
    { path: 'b', size: 6 },
    { path: 'c', size: 4 },
  ];
  assert.deepEqual([...withinBudget(files, 10)], ['a', 'c']);
  assert.deepEqual([...withinBudget([{ path: 'empty', size: 0 }], 0)], ['empty']);
});

test('blob contents are hashed out of the answer of git cat-file', () => {
  const output = Buffer.from('1 blob 2\nhi\nHEAD:none missing\n2 tree 3\n3 blob 0\n\n');
  assert.deepEqual(
    [...blobHashes(output, ['a', 'gone', 'dir', 'b', 'past'])],
    [
      ['a', sha('hi')],
      ['b', sha('')],
    ],
  );
});

test('snapshot files are named after the project and the call, and expire after a day', () => {
  const name = snapshotName('0123456789abcdef', 'a/b c');
  assert.equal(name, '0123456789ab-a_b_c.json');
  assert.ok(isSnapshotName(name) && isSnapshotName(`${name}.tmp`));
  assert.ok(!isSnapshotName('keep-me.json'));
  assert.ok(!isExpired(0, 24 * 60 * 60 * 1000));
  assert.ok(isExpired(0, 24 * 60 * 60 * 1000 + 1));
});

test('the report names what happened to each kind of file', () => {
  const files = Array.from({ length: 12 }, (_, i) => `f${i}`);
  const changes = { changed: files, committed: ['c'], discarded: ['d'], overwritten: ['f0'] };
  const message = describeViolation('phaseproof: not approved. More text.', changes, 'patch');
  assert.match(message, /during that patch while code is closed: f0, .*f9 and 2 more\./);
  assert.match(message, /Code is closed because not approved\.$/);
  assert.match(
    ownerNotice(changes),
    /a shell command changed f1, .* and 1 more; overwrote your uncommitted changes in f0; wiped .* in d; moved HEAD, so the committed code in c is different\./,
  );
});
