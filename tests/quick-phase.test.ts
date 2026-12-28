import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { recordReview } from '../src/gate/io';
import { join } from 'node:path';
import { approvalFile, gateFile } from '../src/phase';
import { readJson } from '../src/kernel/io';
import { cli, PASS, put, tempProject } from './helpers';
import { isRecord } from '../src/kernel';
import { checked, dig, without } from './guards';

const git = (root: string, ...args: string[]) =>
  spawnSync(
    'git',
    ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8' },
  );
const FAIL_REVIEW = 'VERDICT: FAIL\n- [blocker] scope.md:1 too big\n';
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
const passCode = (root: string) =>
  recordReview(root, put(root, '.phaseproof/reviews/phase-01-code.md', PASS));

test('only the owner makes a phase quick, with approve --quick', (t) => {
  const root = project(t);
  assert.match(cli(root, 'approve').err, /docs review for phase 01/);
  const r = cli(root, 'approve', '--quick');
  assert.match(r.out, /Approved as quick: no docs review\./);
  assert.equal(dig(readJson(approvalFile(root, '01'), null), 'size'), 'quick');
  assert.match(cli(root, 'status').out, /approved as quick/);
  assert.match(cli(root, 'gate').err, /code review for phase 01/);
  passCode(root);
  assert.equal(cli(root, 'gate').code, 0);
  assert.equal(dig(readJson(gateFile(root, '01'), null), 'reviews', 'docs'), null);
});

test('a size line in scope.md changes nothing', (t) => {
  const root = project(t);
  put(root, 'phases/phase-01-typo/scope.md', `**Size:** quick\n${SCOPE}`);
  assert.match(cli(root, 'approve').err, /docs review for phase 01/);
});

test('approving as quick over a failed docs review says so', (t) => {
  const root = project(t);
  put(root, '.phaseproof/reviews/phase-01-docs.md', FAIL_REVIEW);
  assert.match(
    cli(root, 'approve', '--quick').out,
    /Approved as quick even though its docs review failed\./,
  );
  assert.match(
    cli(root, 'status').out,
    /skipped, the owner approved it as quick \(verdict is FAIL\)/,
  );
});

test('without --quick, a scope change after a quick approval needs a docs review; old approvals count as full', (t) => {
  const root = project(t);
  cli(root, 'approve', '--quick');
  put(root, 'phases/phase-01-typo/scope.md', `${SCOPE}\nalso rewrite auth\n`);
  assert.match(cli(root, 'status').out, /stale/);
  assert.match(cli(root, 'approve').err, /docs review for phase 01/);
  assert.equal(cli(root, 'approve', '--quick').code, 0);

  const old = project(t);
  put(old, '.phaseproof/reviews/phase-01-docs.md', PASS);
  cli(old, 'approve');
  const a = checked(readJson(approvalFile(old, '01'), null), isRecord);
  put(
    old,
    '.phaseproof/approvals/phase-01.json',
    JSON.stringify(without(without(a, 'size'), 'base')),
  );
  passCode(old);
  rmSync(join(old, '.phaseproof/reviews/phase-01-docs.md'));
  assert.match(cli(old, 'gate').err, /docs review for phase 01/);
});

test('approve rejects unknown options and second folders; files do not count as folders', (t) => {
  const root = project(t);
  assert.match(cli(root, 'approve', '--newbase').err, /unknown option --newbase/);
  put(root, 'phases/phase-01-notes.md', 'notes');
  assert.equal(cli(root, 'approve', '--quick').code, 0);
  put(root, 'phases/phase-01-a-fix/scope.md', SCOPE);
  assert.match(
    cli(root, 'approve', '--quick').err,
    /phase 01 has 2 folders \(phase-01-a-fix, phase-01-typo\)/,
  );
});
