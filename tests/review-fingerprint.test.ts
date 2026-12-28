import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { codeFingerprint, recordReview, reviewRecordFile } from '../src/gate/io';
import { driftSince, isFingerprint } from '../src/gate';
import { reviewDrift } from './gate-calls';
import { approvalFile, gateFile } from '../src/phase';
import { readJson, writeJson } from '../src/kernel/io';
import { respond as post } from '../src/cli/io/post-tool';
import { cli, PASS, put, tempProject } from './helpers';
import { isRecord } from '../src/kernel';
import { checked, dig, isText, listOfKind, must } from './guards';

const git = (root: string, ...args: string[]) =>
  spawnSync(
    'git',
    ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8' },
  );
const SCOPE =
  '# Phase 01\n\n**Goal:** sign in with a code\n\n**Done when:** a user signs in with the emailed code\n';
const REVIEW = '.phaseproof/reviews/phase-01-code.md';
function project(t: TestContext, scope = SCOPE, dir = '') {
  const top = tempProject(t);
  git(top, 'init', '-q');
  const root = dir ? join(top, dir) : top;
  put(root, 'README.md', '# x\n');
  put(root, 'src/app.js', 'export const app = 1;\n');
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-otp/scope.md', scope);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  git(top, 'add', '-A');
  git(top, 'commit', '-qm', 'init');
  return root;
}
const saveReview = (root: string, text = PASS) =>
  post(
    JSON.stringify({
      cwd: root,
      hook_event_name: 'PostToolUse',
      tool_name: 'Write',
      tool_input: { file_path: put(root, REVIEW, text) },
    }),
    root,
  );

test('editing tracked code after the review was saved refuses the gate and names the file', (t) => {
  const root = project(t);
  cli(root, 'approve');
  put(root, 'src/app.js', 'export const app = 2;\n');
  saveReview(root);
  assert.equal(
    isFingerprint(dig(readJson(reviewRecordFile(root, '01'), null), 'fingerprint')),
    true,
  );
  put(root, 'src/app.js', 'export const app = 3;\n');
  const r = cli(root, 'gate');
  assert.equal(r.code, 1);
  assert.match(
    r.err,
    /code changed after the code review was saved: src\/app\.js\. Review the current code again/,
  );
  saveReview(root);
  assert.equal(cli(root, 'gate').code, 0);
});

test('reverting or deleting reviewed code also counts as a change; docs and phaseproof files do not', (t) => {
  const root = project(t);
  cli(root, 'approve');
  put(root, 'src/app.js', 'export const app = 2;\n');
  put(root, 'src/new.js', 'export const n = 1;\n');
  saveReview(root);
  put(root, 'docs/notes.md', 'later notes\n');
  put(root, 'phases/phase-01-otp/progress.md', '# progress\n');
  put(root, 'docs/learnings.md', '- learned\n');
  assert.equal(
    reviewDrift(root, '01', readJson(approvalFile(root, '01'), null), PASS).changed.length,
    0,
  );
  git(root, 'checkout', '--', 'src/app.js');
  assert.deepEqual(
    reviewDrift(root, '01', readJson(approvalFile(root, '01'), null), PASS).changed,
    ['src/app.js'],
  );
  rmSync(join(root, 'src/app.js'));
  rmSync(join(root, 'src/new.js'));
  assert.deepEqual(reviewDrift(root, '01', readJson(approvalFile(root, '01'), null), PASS), {
    changed: ['src/app.js', 'src/new.js'],
    fresh: [],
  });
});

test('staging or committing reviewed code is not a change; a new untracked file only warns', (t) => {
  const root = project(t);
  cli(root, 'approve');
  put(root, 'src/app.js', 'export const app = 2;\n');
  put(root, 'src/new.js', 'export const n = 1;\n');
  saveReview(root);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'build');
  put(root, 'coverage-final.json', '{"run":1}');
  const r = cli(root, 'gate');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /untracked file that appeared after the code review: coverage-final\.json/);
  const gate = readJson(gateFile(root, '01'), null);
  const warnings = checked(dig(gate, 'warnings'), listOfKind(isText));
  assert.match(warnings.join('\n'), /coverage-final\.json/);
  assert.deepEqual(dig(gate, 'testWarnings'), []);
});

test('a review saved without the Write tool, or replaced since it was recorded, warns instead of refusing', (t) => {
  const root = project(t);
  cli(root, 'approve');
  put(root, REVIEW, PASS);
  const unrecorded = cli(root, 'gate');
  assert.equal(unrecorded.code, 0, unrecorded.err);
  assert.match(
    unrecorded.out,
    /code changes made after the code review were not compared: there is no record of the code it saw/,
  );
  rmSync(gateFile(root, '01'));
  saveReview(root);
  put(root, 'src/app.js', 'changed after\n');
  put(root, REVIEW, `${PASS}\n- [minor] README.md:1 another\n`);
  const r = cli(root, 'gate');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /the review file is not the one that was recorded/);
});

test('recordReview only records code reviews of tracked, approved phases', (t) => {
  const root = project(t);
  assert.equal(recordReview(root, join(root, REVIEW)), false);
  cli(root, 'approve');
  assert.equal(recordReview(root, join(root, REVIEW)), false);
  put(root, REVIEW, PASS);
  assert.equal(recordReview(root, join(root, '.phaseproof/reviews/phase-01-docs.md')), false);
  assert.equal(recordReview(root, join(root, 'src/app.js')), false);
  assert.equal(recordReview(root, '/elsewhere/.phaseproof/reviews/phase-01-code.md'), false);
  assert.equal(recordReview(root, join(root, REVIEW)), true);
  assert.equal(recordReview(tempProject(t), REVIEW), false);
});

test('the PostToolUse hook stays silent for file tools and survives junk', (t) => {
  const root = project(t);
  cli(root, 'approve');
  assert.equal(saveReview(root), '');
  assert.ok(readJson(reviewRecordFile(root, '01'), null));
  assert.equal(post(JSON.stringify({ cwd: root, tool_name: 'Edit', tool_input: {} }), root), '');
  assert.equal(post('nope', root), '');
});

test('fingerprints outside git, with bad bases, or of odd files', (t) => {
  assert.equal(codeFingerprint(tempProject(t), 'abc1234'), null);
  const root = project(t);
  assert.equal(codeFingerprint(root, 'not a sha'), null);
  assert.equal(codeFingerprint(root, undefined), null);
  const head = git(root, 'rev-parse', 'HEAD').stdout.trim();
  put(root, '__proto__', 'x');
  put(root, 'constructor', 'y');
  const fp = codeFingerprint(root, head);
  assert.equal(isFingerprint(fp), true);
  assert.equal(typeof fp?.untracked['__proto__'], 'string');
  assert.equal(isFingerprint({ tracked: [], untracked: {} }), false);
  assert.equal(isFingerprint(null), false);
  assert.deepEqual(driftSince(must(fp), must(fp)), { changed: [], fresh: [] });
});

test('a project without git keeps working: no fingerprint, no extra warning', (t) => {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-otp/scope.md', SCOPE);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  cli(root, 'approve');
  saveReview(root);
  const r = cli(root, 'gate');
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.out, /not compared: there is no record/);
});

test('a project in a subfolder of its git repo is fingerprinted too', (t) => {
  const root = project(t, SCOPE, 'apps/web');
  cli(root, 'approve');
  put(root, 'src/app.js', 'export const app = 2;\n');
  saveReview(root);
  assert.equal(
    isFingerprint(dig(readJson(reviewRecordFile(root, '01'), null), 'fingerprint')),
    true,
  );
  assert.equal(cli(root, 'gate', '01').code, 0);
  rmSync(gateFile(root, '01'));
  put(root, 'src/app.js', 'export const app = 3;\n');
  assert.match(cli(root, 'gate').err, /code changed after the code review was saved: src\/app\.js/);
});

test('a reviewed untracked file that changes afterwards refuses the gate', (t) => {
  const root = project(t);
  cli(root, 'approve');
  put(root, 'src/feature.js', 'export const f = 1;\n');
  saveReview(root);
  put(root, 'src/feature.js', 'export const f = 2;\n');
  assert.match(
    cli(root, 'gate').err,
    /code changed after the code review was saved: src\/feature\.js\. Review the current code again\. If a check, formatter or build wrote these files/,
  );
});

test('a failed fingerprint says why at the gate', (t) => {
  const root = project(t);
  cli(root, 'approve');
  const a = readJson(approvalFile(root, '01'), null);
  writeJson(approvalFile(root, '01'), { ...checked(a, isRecord), base: 'f'.repeat(40) });
  assert.equal(recordReview(root, put(root, REVIEW, PASS)), false);
  writeJson(approvalFile(root, '01'), a);
  const r = cli(root, 'gate');
  assert.equal(r.code, 0, r.err);
  assert.match(
    r.out,
    /git could not list the code that differs from the approval's base ffffffffffff/,
  );
});

test('a fingerprint survives being written and read back', (t) => {
  const root = project(t);
  const head = git(root, 'rev-parse', 'HEAD').stdout.trim();
  put(root, '__proto__', 'x');
  const fp = codeFingerprint(root, head);
  const file = join(tempProject(t), 'fp.json');
  writeJson(file, fp);
  const back = readJson(file, null);
  assert.equal(isFingerprint(back), true);
  assert.deepEqual(driftSince(checked(back, isFingerprint), must(codeFingerprint(root, head))), {
    changed: [],
    fresh: [],
  });
  put(root, '__proto__', 'y');
  assert.deepEqual(
    driftSince(checked(back, isFingerprint), must(codeFingerprint(root, head))).changed,
    ['__proto__'],
  );
});

test('a repository with no commits at approval says the review was not compared', (t) => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-otp/scope.md', SCOPE);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  cli(root, 'approve');
  saveReview(root);
  const r = cli(root, 'gate');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /not compared: the phase was approved before the repository had a commit/);
});

test('a tracked file that only starts to differ after the review refuses the gate', (t) => {
  const root = project(t);
  put(root, 'src/other.js', 'export const o = 1;\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'other');
  cli(root, 'approve', '--new-base');
  put(root, 'src/app.js', 'export const app = 2;\n');
  saveReview(root);
  put(root, 'src/other.js', 'export const o = 2;\n');
  assert.match(
    cli(root, 'gate').err,
    /code changed after the code review was saved: src\/other\.js\./,
  );
});

test(
  'a recorded review with code that cannot be read now refuses the gate',
  { skip: process.platform === 'win32' },
  (t) => {
    const root = project(t);
    cli(root, 'approve');
    put(root, 'src/app.js', 'export const app = 2;\n');
    saveReview(root);
    put(root, 'src/odd\nname.js', 'x');
    assert.match(
      cli(root, 'gate').err,
      /code could not be compared with the code review: git could not list or read the code/,
    );
  },
);

test('files hidden from git diff are named at the gate', (t) => {
  const root = project(t);
  cli(root, 'approve');
  put(root, 'src/other.js', 'export const o = 1;\n');
  git(root, 'add', 'src/other.js');
  git(root, 'commit', '-qm', 'other');
  put(root, 'src/app.js', 'export const app = 2;\n');
  saveReview(root);
  git(root, 'update-index', '--assume-unchanged', 'src/other.js');
  const r = cli(root, 'gate');
  assert.equal(r.code, 0, r.err);
  assert.match(
    r.out,
    /assume-unchanged or skip-worktree are not compared with the review: src\/other\.js/,
  );
});
