import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { context, respond } from '../src/cli/io/session';
import { cli, put, tempProject, parsed } from './helpers';
import { readFileSync } from 'node:fs';
import { textValue, isRecord } from '../src/kernel';
import { dig } from './guards';

const git = (root: string, ...args: string[]) =>
  spawnSync(
    'git',
    ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8' },
  );
const SCOPE =
  '# Phase 01\n\n**Goal:** fix the typo in the header\n\n**Done when:** the header reads "Welcome"\n';
function project(t: TestContext, dir = '') {
  const top = tempProject(t);
  git(top, 'init', '-q');
  const root = dir ? join(top, dir) : top;
  put(root, 'README.md', '# x\n');
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-typo/scope.md', SCOPE);
  put(root, 'src/a.test.js', 'test("a", () => { expect(1).toBe(1); });\n');
  put(
    root,
    'src/b.test.js',
    'test("b", () => { expect(2).toBe(2); });\nconst more = "lines to compare";\n',
  );
  git(top, 'add', '-A');
  git(top, 'commit', '-qm', 'init');
  return root;
}

test('session context: phase, goal, open or closed, capped, silent when not ours', (t) => {
  const root = project(t);
  const c = context(root);
  assert.match(
    textValue(c),
    /phaseproof is active\. Current phase: 01 \(phase-01-typo\)\. State: not approved yet, planning\./,
  );
  assert.match(textValue(c), /Goal: fix the typo in the header/);
  assert.match(textValue(c), /Done when: the header reads "Welcome"/);
  assert.match(textValue(c), /Code is closed: phase 01 is not approved/);
  put(root, 'docs/learnings.md', '# Learnings\n');
  cli(root, 'approve', '--quick');
  const after = context(root);
  assert.match(
    textValue(after),
    /01 \(phase-01-typo\), approved as quick\. State: approved, building/,
  );
  assert.match(textValue(after), /Read docs\/learnings\.md/);
  put(
    root,
    'phases/phase-01-typo/scope.md',
    `**Goal:** ${'x'.repeat(5000)}\n\n**Done when:** ${'y'.repeat(5000)}\n`,
  );
  const big = textValue(context(root));
  assert.ok(big.length <= 1500);
  assert.match(
    textValue(big),
    /Code is closed: phase 01 scope changed after it was approved\. The owner runs \/phaseproof:approve 01 --quick again/,
  );
  assert.equal(
    dig(
      parsed(respond(JSON.stringify({ cwd: root, source: 'compact' }), ''), isRecord),
      'hookSpecificOutput',
      'hookEventName',
    ),
    'SessionStart',
  );
  put(root, '.phaseproof/state.json', JSON.stringify({ version: 1, phase: { x: 1 } }));
  assert.equal(context(root), null);
  assert.equal(respond(JSON.stringify({ cwd: tempProject(t) }), ''), '');
  assert.equal(respond('nope', ''), '');
});

test('session context is re-injected on fork as well', () => {
  const hooks = parsed(
    readFileSync(join(import.meta.dirname, '..', 'hooks', 'hooks.json'), 'utf8'),
    isRecord,
  );
  assert.match(textValue(dig(hooks, 'hooks', 'SessionStart', '0', 'matcher')), /\bfork\b/);
});
