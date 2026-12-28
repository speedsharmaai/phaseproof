import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decide } from './gate-calls';
import { approvalFile } from '../src/phase';
import { configHash } from '../src/phase/io';
import { readJson, writeJson } from '../src/kernel/io';
import { respond as post } from '../src/cli/io/post-tool';
import { cli, PASS, put, tempProject, parsed } from './helpers';
import { checked, dig, reasonOf, without } from './guards';
import { isRecord } from '../src/kernel';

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

test('changing the checks or doc paths after approval closes code and refuses the gate until the owner approves again', (t) => {
  const root = project(t);
  assert.equal(cli(root, 'approve').code, 0);
  assert.equal(dig(readJson(approvalFile(root, '01'), null), 'configHash'), configHash(root));
  saveReview(root);
  const config = join(root, '.phaseproof/config.json');
  const original = readFileSync(config, 'utf8');
  writeJson(config, { checks: ['true'] });
  assert.match(reasonOf(write(root, 'src/app.js')), /changed after phase 01 was approved/);
  assert.match(
    cli(root, 'gate').err,
    /checks or doc paths in \.phaseproof\/config\.json changed since phase 01 was approved/,
  );
  assert.match(cli(root, 'status').out, /stale, checks or doc paths changed since approval/);
  writeJson(config, {
    ...parsed(original, isRecord),
    docPaths: ['docs/', 'phases/', 'design/', 'src/'],
  });
  assert.match(cli(root, 'gate').err, /changed since phase 01 was approved/);
  writeFileSync(config, original);
  assert.equal(cli(root, 'gate').code, 0);
});

test('approvals from before 0.5 have no config hash and are not refused for it', (t) => {
  const root = project(t);
  cli(root, 'approve');
  const a = checked(readJson(approvalFile(root, '01'), null), isRecord);
  writeJson(approvalFile(root, '01'), without(a, 'configHash'));
  writeJson(join(root, '.phaseproof/config.json'), {
    checks: ['node -e "process.exit(0)"', 'node -e "1"'],
  });
  saveReview(root);
  assert.equal(cli(root, 'gate').code, 0);
});

test('approve shows the checks it binds, and odd doc paths', (t) => {
  const root = project(t);
  writeJson(join(root, '.phaseproof/config.json'), {
    checks: ['npm test', 'npm run lint'],
    docPaths: ['docs/', ''],
  });
  const r = cli(root, 'approve');
  assert.match(r.out, /The gate will run: npm test ; npm run lint\./);
  assert.match(r.out, /Always writable as docs: docs\/\./);
  assert.equal(write(root, 'src/app.js').allow, true);
  writeJson(join(root, '.phaseproof/config.json'), { checks: [], docPaths: ['', './', '/'] });
  rmSync(approvalFile(root, '01'));
  assert.match(cli(root, 'approve').out, /No checks are configured/);
  rmSync(approvalFile(root, '01'));
  assert.match(reasonOf(write(root, 'src/app.js')), /not approved/);
});

test('a malformed config cannot open code or crash approve', (t) => {
  const root = project(t);
  const config = join(root, '.phaseproof/config.json');
  writeJson(config, { checks: 'npm test', docPaths: 1 });
  assert.match(reasonOf(write(root, 'src/app.js')), /not approved/);
  const r = cli(root, 'approve');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /No checks are configured/);
  writeFileSync(config, '[1, 2]');
  assert.match(cli(root, 'status').out, /phase 01/);
});
