// The gate's own logic, on values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countsForBudget, linesIn, overBudget } from '../src/gate/budget';
import { allPassed, outputTail } from '../src/gate/checks';
import { parseEditRecord } from '../src/gate/edit-record';
import { nameStatus, nulList, numstat, plusPath, treeEntries } from '../src/gate/git-output';
import { isSkipLine, isWatched } from '../src/gate/skips';
import {
  allowedRemovals,
  isCommitId,
  removedTests,
  skippedInDiff,
  skippedInNewFile,
} from '../src/gate/tampering';
import { isTestFile, TEST_GLOBS } from '../src/gate/test-files';
import { isDoc, usableDocPath } from '../src/phase/documents';
import * as gate from '../src/gate';

import {
  driftSince,
  firstFew,
  foldedFingerprint,
  isCodeFile,
  isFingerprint,
} from '../src/gate/fingerprint';
import {
  cannotRead,
  hiddenEntries,
  noBase,
  notCompared,
  readReviewRecord,
  withHidden,
} from '../src/gate/review-drift';
import { createHash } from 'node:crypto';
import { textValue } from '../src/kernel';
import { dig } from './guards';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

test('a document is Markdown or sits in a doc path, and a path of dots names none', () => {
  assert.ok(isDoc('a/README.MD', []));
  assert.ok(isDoc('docs', ['docs/']));
  assert.ok(isDoc('docs/a.txt', ['docs/']));
  assert.ok(!isDoc('src/a.js', ['.', './', '', 7, null]));
  for (const bad of ['', '.', './', ' / ', 7, null]) assert.ok(!usableDocPath(bad), String(bad));
});

test('git listings are read into names, codes and counts', () => {
  assert.deepEqual(nulList('a\0\0b\0'), ['a', 'b']);
  assert.deepEqual(nameStatus('D\0a\0R90\0b\0c\0M\0d\0'), [
    { code: 'D', from: 'a', to: 'a' },
    { code: 'R', from: 'b', to: 'c' },
    { code: 'M', from: 'd', to: 'd' },
  ]);
  assert.deepEqual(nameStatus('C75\0only'), [{ code: 'C', from: 'only', to: '' }]);
  assert.deepEqual(treeEntries('100644 blob abc\ta b\0'), [
    { path: 'a b', type: 'blob', oid: 'abc' },
  ]);
  assert.deepEqual(numstat('1\t2\ta\0-\t-\tbin\0' + '3\t0\t\0old\0new\0'), [
    { path: 'a', changedLines: 3 },
    { path: 'bin', changedLines: 0 },
    { path: 'new', changedLines: 3 },
  ]);
  assert.deepEqual(numstat('1\t1\t\0'), [{ path: '', changedLines: 2 }]);
});

test('the path of a "+++" line, quoted by git or not', () => {
  assert.equal(plusPath('+++ b/tests/a.js\t'), 'tests/a.js');
  assert.equal(plusPath('+++ "b/tests/\\"q\\".js"\t'), 'tests/"q".js');
  assert.equal(plusPath('+++ /dev/null'), null);
  assert.equal(plusPath('+++ "b/broken'), null);
});

test('a skip counts only on an added line of a watched file', () => {
  const diff = [
    'diff',
    '--- a/tests/a.test.js',
    '+++ b/tests/a.test.js',
    '@@',
    '-it.skip()',
    '+  it.skip("x")  ',
    '++ t.skip()',
    '--- a/src/a.js',
    '+++ b/src/a.js',
    '+it.skip()',
  ].join('\n');
  assert.deepEqual(skippedInDiff(diff), [
    { file: 'tests/a.test.js', line: 'it.skip("x")' },
    { file: 'tests/a.test.js', line: '+ t.skip()' },
  ]);
  assert.deepEqual(skippedInDiff('+it.skip()'), []);
  assert.deepEqual(skippedInNewFile('a.test.js', `ok\n  ${'x'.repeat(200)} it.only()\nit.skip()`), [
    { file: 'a.test.js', line: `${'x'.repeat(120)}` },
  ]);
  assert.deepEqual(skippedInNewFile('a.test.js', 'ok'), []);
});

test('test files and skip lines are known by name and language', () => {
  assert.ok(isTestFile('tests/a.py'));
  assert.ok(!isTestFile('tests/fixtures/a.py'));
  assert.ok(TEST_GLOBS.includes('**/*.rs'));
  assert.ok(isSkipLine('a_test.go', 't.Skip("x")'));
  assert.ok(!isSkipLine('notes.txt', 't.Skip("x")'));
  assert.ok(isWatched('src/lib.rs'));
  assert.ok(!isWatched('src/lib.go'));
});

test('a test is removed when it is gone from the index or the disk and did not move', () => {
  const state = {
    head: new Map([
      ['tests/gone.test.js', '1'],
      ['tests/moved.test.js', '2'],
      ['tests/staged.test.js', '3'],
      ['tests/kept.test.js', '4'],
    ]),
    tracked: new Set(['tests/kept.test.js', 'tests/new.test.js']),
    committed: [
      { code: 'D', from: 'tests/old.test.js', to: 'tests/old.test.js' },
      { code: 'R', from: 'tests/away.test.js', to: 'src/away.js' },
      { code: 'D', from: 'src/a.js', to: 'src/a.js' },
    ],
    staged: [
      { code: 'R', from: 'tests/staged.test.js', to: 'tests/new.test.js' },
      { code: 'R', from: 'tests/lost.test.js', to: 'tests/void.test.js' },
    ],
    movedTo: new Set(['2']),
    isFile: (path: string) => ['tests/kept.test.js', 'tests/new.test.js'].includes(path),
  };
  assert.deepEqual(removedTests(state), [
    'tests/old.test.js',
    'tests/away.test.js',
    'tests/lost.test.js',
    'tests/gone.test.js',
  ]);
});

test('the removals a scope allows: a file by name, a folder by its slash', () => {
  const isAllowed = allowedRemovals('`tests/a.js`, old/\nnone');
  assert.ok(isAllowed('tests/a.js'));
  assert.ok(isAllowed('old/b.js'));
  assert.ok(!isAllowed('none'));
  assert.ok(!allowedRemovals(undefined)('a'));
  assert.ok(isCommitId('abcdef1'));
  for (const bad of ['abc', 'ABCDEF1', 5, ['abcdef1'], null])
    assert.ok(!isCommitId(bad), String(bad));
});

test('the budget counts code lines and says which limit is passed', () => {
  assert.ok(countsForBudget('src/a.js', ['docs/']));
  for (const path of ['docs/a', 'a.md', '.phaseproof', '.phaseproof/x'])
    assert.ok(!countsForBudget(path, ['docs/']), path);
  assert.deepEqual(['', 'a', 'a\n', 'a\nb', 'a\0\n'].map(linesIn), [0, 1, 1, 2, 0]);
  const used = { lines: 10, files: 3 };
  assert.equal(
    overBudget({ lines: 9, files: 2 }, used),
    '10 lines (budget 9) and 3 files (budget 2)',
  );
  assert.equal(overBudget({ lines: null, files: 3 }, used), null);
  assert.equal(overBudget(null, used), null);
  assert.equal(overBudget({ lines: 1, files: 1 }, null), null);
});

test('a check keeps the last 20 lines and why it could not run', () => {
  const output = `${Array.from({ length: 30 }, (_, i) => i).join('\r\n')}\n\n`;
  assert.equal(outputTail(output, undefined).split('\n')[0], '10');
  assert.equal(outputTail('', 'spawn failed'), 'phaseproof: spawn failed');
  assert.ok(allPassed([{ code: 0 }]));
  assert.ok(!allPassed([]));
  assert.ok(!allPassed([{ code: 0 }, { code: 1 }]));
});

test('two fingerprints differ by path, content or presence; a new file git does not know is fresh', () => {
  const before = { tracked: { a: '1', gone: '2' }, untracked: { u: '3', same: '4' } };
  const now = { tracked: { a: '9', added: '5' }, untracked: { fresh: '6', same: '4' } };
  assert.deepEqual(driftSince(before, now), {
    changed: ['a', 'added', 'gone', 'u'],
    fresh: ['fresh'],
  });
  assert.ok(isFingerprint(before));
  for (const bad of [
    null,
    {},
    { tracked: {}, untracked: [] },
    { tracked: { a: 1 }, untracked: {} },
  ])
    assert.ok(!isFingerprint(bad));
  assert.equal(
    foldedFingerprint({ tracked: { b: '2' }, untracked: { a: '1' } }),
    sha('[[["a","1"],["b","2"]],[]]'),
  );
  assert.ok(isCodeFile('src/a.js', ['docs/']));
  assert.ok(!isCodeFile('.PhaseProof/x', []));
  assert.equal(firstFew(['a', 'b', 'c'], 2), 'a, b and 1 more');
  assert.equal(firstFew(['a'], 2), 'a');
});

test('a recorded review is used only when it is this review and holds a fingerprint', () => {
  const fingerprint = { tracked: {}, untracked: {} };
  const read = (record: unknown) =>
    readReviewRecord({ record, reviewText: 'PASS', tool: 'the tool' });
  assert.match(textValue(dig(read(null), 'why')), /there is no record .* saved with the tool;/);
  assert.match(textValue(dig(read('text'), 'why')), /is not the one that was recorded/);
  assert.match(textValue(dig(read({ review: 'x' }), 'why')), /some other way than the tool/);
  assert.equal(dig(read({ review: sha('PASS'), error: 'because' }), 'why'), 'because');
  assert.equal(dig(read({ review: sha('PASS'), error: 5 }), 'why'), 'the record is damaged');
  assert.deepEqual(read({ review: sha('PASS'), base: 'b', fingerprint }), {
    isUsable: true,
    base: 'b',
    fingerprint,
  });
});

test('what cannot be compared says so, and hidden files are named', () => {
  assert.equal(
    notCompared('why').warning,
    'code changes made after the code review were not compared: why',
  );
  assert.equal(noBase(true).skipped, true);
  assert.deepEqual(noBase(false), { changed: [], fresh: [] });
  assert.equal(cannotRead('slow').unknown, 'slow; run the gate again');
  assert.match(textValue(cannotRead(undefined).unknown), /^git could not list or read/);
  const drift = { changed: ['a'], fresh: [] };
  assert.equal(withHidden(drift, []), drift);
  assert.match(
    textValue(withHidden(drift, ['1', '2', '3', '4', '5', '6']).warning),
    /1, 2, 3, 4, 5 and 1 more$/,
  );
  assert.deepEqual(hiddenEntries('H a\0h b\0S c\0'), ['b', 'c']);
});

test('the last edit is read from a record of any shape', () => {
  assert.deepEqual(parseEditRecord({ at: '1970-01-01T00:00:01.000Z', mtime: 5 }), {
    at: 1000,
    mtime: 5,
  });
  for (const raw of [null, 'x', { at: 'no', mtime: Infinity }])
    assert.deepEqual(parseEditRecord(raw), { at: null, mtime: null });
  assert.equal(typeof gate.isTestFile, 'function');
});
