import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decide } from './gate-calls';
import { scopeHash } from '../src/phase/io';
import { writeJson } from '../src/kernel/io';
import { samePath, textValue } from '../src/kernel';
import { respond as post } from '../src/cli/io/post-tool';
import { context } from '../src/cli/io/session';
import { cli, PASS, put, tempProject } from './helpers';
import { reasonOf } from './guards';

const git = (root: string, ...args: string[]) =>
  spawnSync(
    'git',
    ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8' },
  );
const SCOPE =
  '# Phase 01\n\n**Goal:** sign in with a code\n\n**Done when:** a user signs in with the emailed code\n';
const LOCKED = `${SCOPE}\n**Locked tests:** tests/otp.test.js\n`;
const REVIEW = '.phaseproof/reviews/phase-01-code.md';
const PINNED = 'e64fe665c18b692b3bda82decd2301ccf7ad59ac9e1f55cfa7b14f25a1354666';
const PINNED_NONE = '23faa4698f87117f688c9d960dad10edb8eb16a96505c7bfccb19803430b8125';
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
const write = (root: string, rel: string) =>
  decide({ root, toolName: 'Write', toolInput: { file_path: join(root, rel) } });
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

test('a locked test can be written before approval; other listed files cannot', (t) => {
  const root = project(t, `${SCOPE}\n**Locked tests:**\n- tests/otp.test.js\n- src/app.js\n`);
  assert.equal(write(root, 'tests/otp.test.js').allow, true);
  assert.equal(write(root, 'tests/other.test.js').allow, false);
  assert.match(reasonOf(write(root, 'src/app.js')), /phase 01 is not approved/);
});

test('approve refuses locked tests that are missing, outside the project or not tests, and names the ones it locks', (t) => {
  const root = project(t, LOCKED);
  assert.match(cli(root, 'approve').err, /locked test tests\/otp\.test\.js does not exist yet/);
  put(root, 'phases/phase-01-otp/scope.md', `${SCOPE}\n**Locked tests:** ../outside.test.js\n`);
  assert.match(cli(root, 'approve').err, /outside the project/);
  put(
    root,
    'phases/phase-01-otp/scope.md',
    `${SCOPE}\n**Locked tests:** .phaseproof/runs/x.test.js\n`,
  );
  assert.match(cli(root, 'approve').err, /outside the project/);
  put(root, 'phases/phase-01-otp/scope.md', `${SCOPE}\n**Locked tests:** src/app.js\n`);
  assert.match(cli(root, 'approve').err, /does not look like a test file/);
  put(root, 'phases/phase-01-otp/scope.md', `${SCOPE}\n**Locked tests:** tests/\n`);
  put(root, 'tests/a.test.js', 'x');
  assert.match(cli(root, 'approve').err, /does not exist yet, or is not a file/);
  put(root, 'phases/phase-01-otp/scope.md', LOCKED);
  put(root, 'tests/otp.test.js', 'test("otp", () => {});\n');
  const r = cli(root, 'approve');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Locked tests, closed to edits until the gate: tests\/otp\.test\.js\./);
  assert.match(cli(root, 'status').out, /locked tests tests\/otp\.test\.js/);
  assert.match(
    textValue(context(root)),
    /Locked tests \(make them pass, never edit them\): tests\/otp\.test\.js/,
  );
});

test('after approval a locked test is closed to file tools, and a shell edit closes code and the gate', (t) => {
  const root = project(t, LOCKED);
  put(root, 'tests/otp.test.js', 'test("otp", () => { expect(code).toBe("123456"); });\n');
  assert.equal(cli(root, 'approve').code, 0);
  const d = write(root, 'tests/otp.test.js');
  assert.equal(d.allow, false);
  assert.match(reasonOf(d), /locked test of phase 01/);
  assert.equal(write(root, 'src/app.js').allow, true);
  writeFileSync(join(root, 'tests/otp.test.js'), 'test("otp", () => {});\n');
  assert.match(
    reasonOf(write(root, 'src/app.js')),
    /locked test tests\/otp\.test\.js changed after phase 01 was approved\. If that was not meant to happen, stop and ask the owner to restore it/,
  );
  saveReview(root);
  assert.match(
    cli(root, 'gate').err,
    /locked test tests\/otp\.test\.js changed since phase 01 was approved\. The owner restores it, or approves again/,
  );
  rmSync(join(root, 'tests/otp.test.js'));
  assert.match(cli(root, 'gate').err, /locked test tests\/otp\.test\.js changed/);
  writeFileSync(
    join(root, 'tests/otp.test.js'),
    'test("otp", () => { expect(code).toBe("123456"); });\r\n',
  );
  assert.equal(write(root, 'src/app.js').allow, true);
});

test('scopes without locked tests hash as before, so older approvals stay valid', (t) => {
  const root = project(t);
  const before = scopeHash(root, '01');
  put(root, 'phases/phase-01-otp/scope.md', `${SCOPE}\n**Locked tests:** none\n`);
  assert.notEqual(scopeHash(root, '01'), before);
  put(root, 'phases/phase-01-otp/scope.md', SCOPE);
  assert.equal(scopeHash(root, '01'), before);
});

test('the scope hash of a phase without locked tests is the same as in 0.4', (t) => {
  const root = tempProject(t);
  put(root, 'phases/phase-01-x/scope.md', '# Phase 01\n\n**Goal:** g\n');
  put(root, 'phases/phase-01-x/tasks.md', '# Tasks\n');
  assert.equal(scopeHash(root, '01'), PINNED);
  put(root, 'phases/phase-01-x/scope.md', '# Phase 01\n\n**Goal:** g\n\n**Locked tests:** none\n');
  assert.equal(scopeHash(root, '01'), PINNED_NONE);
});

test('a locked test under the doc paths is still closed after approval', (t) => {
  const root = project(t, `${SCOPE}\n**Locked tests:** phases/phase-01-otp/otp.test.js\n`);
  assert.equal(write(root, 'phases/phase-01-otp/otp.test.js').allow, true);
  put(root, 'phases/phase-01-otp/otp.test.js', 'test("otp", () => {});\n');
  assert.equal(cli(root, 'approve').code, 0);
  assert.match(reasonOf(write(root, 'phases/phase-01-otp/otp.test.js')), /locked test of phase 01/);
  assert.equal(write(root, 'phases/phase-01-otp/notes.txt').allow, true);
});

test('approve refuses absolute, backslashed, symlinked and wrongly cased locked paths', (t) => {
  const root = project(t, SCOPE);
  put(root, 'tests/otp.test.js', 'test("otp", () => {});\n');
  const lock = (line: string) =>
    put(root, 'phases/phase-01-otp/scope.md', `${SCOPE}\n**Locked tests:** ${line}\n`);
  lock(join(root, 'tests/otp.test.js'));
  assert.match(cli(root, 'approve').err, /relative to the project folder, with forward slashes/);
  lock('tests\\otp.test.js');
  assert.match(cli(root, 'approve').err, /forward slashes/);
  lock('Tests/OTP.test.js');
  assert.match(cli(root, 'approve').err, /differs in upper and lower case|does not exist yet/);
  if (process.platform !== 'win32') {
    symlinkSync(join(root, 'src'), join(root, 'spec'));
    lock('spec/app.js');
    assert.equal(write(root, 'spec/app.js').allow, false);
    assert.match(cli(root, 'approve').err, /symlink/);
  }
  lock('./tests//otp.test.js');
  assert.equal(cli(root, 'approve').code, 0);
  assert.equal(write(root, 'tests/otp.test.js').allow, false);
});

test('locked paths match without regard to case on every system', () => {
  assert.equal(samePath('Tests/OTP.test.js', 'tests/otp.test.js'), true);
  assert.equal(samePath('tests/a.test.js', 'tests/b.test.js'), false);
});

test('locked paths written in another Unicode form still match', () => {
  assert.equal(samePath('tests/café.test.js', 'tests/café.test.js'), true);
});

test('before approval only new tests can be written as locked tests, in any spelling', (t) => {
  const root = project(t, `${SCOPE}\n**Locked tests:** tests/old.test.js, tests/new.test.js\n`);
  put(root, 'tests/old.test.js', 'test("old", () => { expect(1).toBe(1); });\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'old test');
  assert.match(reasonOf(write(root, 'tests/old.test.js')), /not approved/);
  assert.equal(write(root, 'Tests/OLD.test.js').allow, false);
  assert.equal(write(root, 'tests/new.test.js').allow, true);
  put(root, 'tests/new.test.js', 'test("new", () => {});\n');
  assert.equal(write(root, 'tests/new.test.js').allow, true);
});

test('in a subfolder project or a repo without commits, new locked tests can be written', (t) => {
  const sub = project(
    t,
    `${SCOPE}\n**Locked tests:** tests/new.test.js, src/app.test.js\n`,
    'apps/web',
  );
  put(sub, 'src/app.test.js', 'x');
  git(join(sub, '..', '..'), 'add', '-A');
  git(join(sub, '..', '..'), 'commit', '-qm', 'app test');
  assert.equal(write(sub, 'tests/new.test.js').allow, true);
  assert.match(reasonOf(write(sub, 'src/app.test.js')), /not approved/);
  const fresh = tempProject(t);
  git(fresh, 'init', '-q');
  cli(fresh, 'init');
  put(fresh, 'phases/phase-01-otp/scope.md', `${SCOPE}\n**Locked tests:** tests/new.test.js\n`);
  assert.equal(write(fresh, 'tests/new.test.js').allow, true);
});

test('once approved, a locked test stays closed even after it is taken off the list or the doc paths widen', (t) => {
  const root = project(t, `${SCOPE}\n**Locked tests:** docs/spec.test.js, tests/otp.test.js\n`);
  put(root, 'docs/spec.test.js', 'test("spec", () => {});\n');
  put(root, 'tests/otp.test.js', 'test("otp", () => {});\n');
  assert.equal(cli(root, 'approve').code, 0);
  put(root, 'phases/phase-01-otp/scope.md', SCOPE);
  assert.match(reasonOf(write(root, 'docs/spec.test.js')), /locked test of phase 01/);
  writeJson(join(root, '.phaseproof/config.json'), {
    checks: ['node -e "process.exit(0)"'],
    docPaths: ['docs/', 'phases/', 'design/', 'tests/', 'src/'],
  });
  assert.match(reasonOf(write(root, 'tests/otp.test.js')), /locked test of phase 01/);
  put(
    root,
    'phases/phase-01-otp/scope.md',
    `${SCOPE}\n**Locked tests:** docs/spec.test.js, tests/otp.test.js\n`,
  );
  assert.match(reasonOf(write(root, 'src/app.js')), /changed after phase 01 was approved/);
  assert.match(reasonOf(write(root, 'tests/fresh.test.js')), /changed after phase 01 was approved/);
  assert.equal(write(root, 'docs/notes.txt').allow, true);
});

test('a committed test under the doc paths stays writable as a doc before approval', (t) => {
  const root = project(t, `${SCOPE}\n**Locked tests:** docs/spec.test.js\n`);
  put(root, 'docs/spec.test.js', 'test("spec", () => {});\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'spec');
  assert.equal(write(root, 'docs/spec.test.js').allow, true);
});

test('outside git only new locked tests can be written; a broken HEAD keeps them closed', (t) => {
  const plain = tempProject(t);
  cli(plain, 'init');
  put(
    plain,
    'phases/phase-01-otp/scope.md',
    `${SCOPE}\n**Locked tests:** tests/a.test.js, tests/b.test.js\n`,
  );
  put(plain, 'tests/a.test.js', 'x');
  assert.equal(write(plain, 'tests/a.test.js').allow, false);
  assert.equal(write(plain, 'tests/b.test.js').allow, true);
  const root = project(t, `${SCOPE}\n**Locked tests:** tests/new.test.js\n`);
  const ref = git(root, 'symbolic-ref', 'HEAD').stdout.trim();
  writeFileSync(join(root, '.git', ...ref.split('/')), `${'d'.repeat(40)}\n`);
  assert.equal(write(root, 'tests/new.test.js').allow, false);
});

test('a symlink to a locked test is closed too', { skip: process.platform === 'win32' }, (t) => {
  const root = project(t, LOCKED);
  put(root, 'tests/otp.test.js', 'test("otp", () => {});\n');
  cli(root, 'approve');
  symlinkSync(join(root, 'tests'), join(root, 'alias'));
  assert.match(reasonOf(write(root, 'alias/otp.test.js')), /locked test of phase 01/);
});

test('re-approving without a locked test says which locks were dropped', (t) => {
  const root = project(t, LOCKED);
  put(root, 'tests/otp.test.js', 'test("otp", () => {});\n');
  cli(root, 'approve');
  put(root, 'phases/phase-01-otp/scope.md', SCOPE);
  assert.match(cli(root, 'approve', '--quick').out, /No longer locked: tests\/otp\.test\.js\./);
});
