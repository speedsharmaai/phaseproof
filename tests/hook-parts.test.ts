import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { approvedProject, cli, gitProject, put, tempProject, parsed } from './helpers';
import { respond as afterTool } from '../src/cli/io/post-tool';
import { respond as onStop } from '../src/cli/io/stop';
import { context, respond as onSession } from '../src/cli/io/session';
import { adapterFor } from '../src/cli/adapter';
import {
  blockerLines,
  clip,
  cut,
  failedRunLines,
  failingResults,
  scopeNote,
  taskInProgress,
} from '../src/cli/session-words';
import { textValue, isRecord } from '../src/kernel';
import { dig } from './guards';

test('each host has an adapter and an unknown name has none', () => {
  for (const name of ['claude', 'codex', 'copilot', 'gemini', 'antigravity']) {
    assert.equal(typeof adapterFor(name)?.read, 'function', name);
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
  assert.equal(scopeNote('**Goal:** ' + 'x'.repeat(400), 'Goal')?.length, 300);
});

test('the first open task is named with the heading above it', () => {
  const tasks = '## One\n- [x] done\n## Two\n1. [ ] next \n- [ ] later\n';
  assert.equal(taskInProgress(tasks), 'Two: next');
  assert.equal(taskInProgress('- [ ] alone\n## After\n'), 'alone');
  assert.equal(taskInProgress('- [x] done\n'), null);
  assert.equal(taskInProgress(''), null);
});

test('three blockers are shown and the rest counted', () => {
  const verdict = { pass: false, reason: '', blockers: ['a', 'b', 'c', 'd'] };
  const lines = blockerLines(verdict, '02', false);
  assert.equal(lines[0], 'Blockers in the last code review, .phaseproof/reviews/phase-02-code.md:');
  assert.deepEqual(lines.slice(1), ['  a', '  b', '  c', '  and 1 more']);
  assert.match(
    textValue(blockerLines(verdict, '02', true)[0]),
    /code was edited after this review/,
  );
  assert.deepEqual(blockerLines({ pass: true, reason: '', blockers: [] }, '02', true), []);
});

test('the failed commands of the last run are named with the end of the first one', () => {
  const run = { results: [null, { code: 0, cmd: 'ok' }, { code: 1, cmd: 'no', tail: 'a\n\nb\n' }] };
  const failing = failingResults(run);
  assert.equal(failing.length, 1);
  assert.deepEqual(failedRunLines(failing, false), ['Last check run failed: no', '  a', '  b']);
  assert.match(textValue(failedRunLines(failing, true)[0]), /run check again/);
  for (const odd of [null, 5, {}, { results: 'x' }]) assert.deepEqual(failingResults(odd), []);
  assert.deepEqual(failedRunLines([], false), []);
});

test('each tool that edits a file records the edit', (t) => {
  for (const tool of ['Write', 'Edit', 'MultiEdit']) {
    const root = approvedProject(t);
    const call = { cwd: root, tool_name: tool, tool_input: { file_path: join(root, 'src/a.js') } };
    afterTool(JSON.stringify(call), root);
    assert.ok(existsSync(join(root, '.phaseproof/cache/last-edit.json')), tool);
  }
});

test('the stop reminder names three failed checks at most', (t) => {
  const failing = [1, 2, 3, 4].map((n) => `node -e "process.exit(${n})"`);
  const root = gitProject(t, { checks: failing });
  assert.equal(cli(root, 'approve').code, 0);
  assert.equal(cli(root, 'check').code, 1);
  const reason = textValue(
    dig(parsed(onStop(JSON.stringify({ cwd: root }), root), isRecord), 'reason'),
  );
  assert.match(reason, /exit\(3\)/);
  assert.doesNotMatch(reason, /exit\(4\)/);
});

test('the session note about the phase stops at 1500 characters', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  const long = 'x'.repeat(400);
  const tests = [1, 2, 3, 4, 5].map((n) => `tests/${long}${n}.test.js`).join(', ');
  const scope = `# Phase 01\n\n**Goal:** ${long}\n\n**Done when:** ${long}\n\n**Locked tests:** ${tests}\n`;
  put(root, 'phases/phase-01-auth/scope.md', scope);
  assert.equal(context(root)?.length, 1500);
});

test('a compacted or cleared session is told the facts again', (t) => {
  for (const source of ['compact', 'clear']) {
    const root = approvedProject(t);
    put(root, '.phaseproof/cache/seen-s1.json', '[]');
    onSession(JSON.stringify({ cwd: root, source, session_id: 's1' }), root);
    assert.equal(existsSync(join(root, '.phaseproof/cache/seen-s1.json')), false, source);
  }
});

test('five locked tests are named and the rest counted', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  const tests = [1, 2, 3, 4, 5, 6].map((n) => `tests/${n}.test.js`).join(', ');
  put(root, 'phases/phase-01-auth/scope.md', `# Phase 01\n\n**Locked tests:** ${tests}\n`);
  assert.match(textValue(context(root)), /tests\/5\.test\.js and 1 more/);
});
