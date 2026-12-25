import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adapterFor,
  blockerLines,
  clip,
  cut,
  failedRunLines,
  failingResults,
  scopeNote,
  taskInProgress,
} from './internals/cli/hooks.mjs';

test('each host has an adapter and an unknown name has none', () => {
  for (const name of ['claude', 'codex', 'copilot', 'gemini', 'antigravity']) {
    assert.equal(typeof adapterFor(name).read, 'function', name);
  }
  assert.equal(adapterFor('nope'), undefined);
});

test('text is cut without halving a character', () => {
  assert.equal(cut('ab\u{1F600}', 3), 'ab');
  assert.equal(clip('abcdef', 6), 'abcdef');
  assert.equal(clip('abcdefg', 6), 'abc...');
});

test('a scope line is shortened, and a missing or empty one is left out', () => {
  assert.equal(scopeNote('**Goal:** sign in\n', 'Goal'), 'sign in');
  assert.equal(scopeNote('**Goal:**\n', 'Goal'), null);
  assert.equal(scopeNote('**Goal:** ' + 'x'.repeat(400), 'Goal').length, 300);
});

test('the first open task is named with the heading above it', () => {
  const tasks = '## One\n- [x] done\n## Two\n1. [ ] next \n- [ ] later\n';
  assert.equal(taskInProgress(tasks), 'Two: next');
  assert.equal(taskInProgress('- [ ] alone\n## After\n'), 'alone');
  assert.equal(taskInProgress('- [x] done\n'), null);
  assert.equal(taskInProgress(''), null);
});

test('three blockers are shown and the rest counted', () => {
  const verdict = { blockers: ['a', 'b', 'c', 'd'] };
  const lines = blockerLines(verdict, '02', false);
  assert.equal(lines[0], 'Blockers in the last code review, .phaseproof/reviews/phase-02-code.md:');
  assert.deepEqual(lines.slice(1), ['  a', '  b', '  c', '  and 1 more']);
  assert.match(blockerLines(verdict, '02', true)[0], /code was edited after this review/);
  assert.deepEqual(blockerLines({ blockers: [] }, '02', true), []);
});

test('the failed commands of the last run are named with the end of the first one', () => {
  const run = { results: [null, { code: 0, cmd: 'ok' }, { code: 1, cmd: 'no', tail: 'a\n\nb\n' }] };
  const failing = failingResults(run);
  assert.equal(failing.length, 1);
  assert.deepEqual(failedRunLines(failing, false), ['Last check run failed: no', '  a', '  b']);
  assert.match(failedRunLines(failing, true)[0], /run check again/);
  for (const odd of [null, 5, {}, { results: 'x' }]) assert.deepEqual(failingResults(odd), []);
  assert.deepEqual(failedRunLines([], false), []);
});
