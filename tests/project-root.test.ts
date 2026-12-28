import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { decide } from './gate-calls';
import { approvalFile } from '../src/phase';
import { findRoot } from '../src/phase/io';
import { readJson } from '../src/kernel/io';
import { respond as hook } from '../src/cli/io/pre-tool';
import { approvedProject, cli, PASS, put, tempProject, parsed } from './helpers';
import { checked, dig, reasonOf } from './guards';
import { isRecord } from '../src/kernel';

const git = (root: string, ...args: string[]) =>
  spawnSync(
    'git',
    ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8' },
  );
const write = (root: string, rel: string) =>
  decide({ root, toolName: 'Write', toolInput: { file_path: join(root, rel) } });

test('the CLI finds the project from a subfolder, the same root the hook uses', (t) => {
  const root = approvedProject(t);
  const sub = join(root, 'packages', 'web');
  put(sub, 'index.js');
  assert.equal(findRoot(sub), root);
  assert.equal(findRoot(root), root);
  const r = spawnSync(
    process.execPath,
    [join(import.meta.dirname, '..', 'scripts', 'phaseproof.mjs'), 'status'],
    { cwd: sub, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: '' } },
  );
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /phase 01/);
  const viaHook = parsed(
    hook(
      JSON.stringify({
        cwd: sub,
        tool_name: 'Write',
        tool_input: { file_path: join(root, '.phaseproof/approvals/phase-01.json') },
      }),
      '',
    ),
    isRecord,
  );
  assert.equal(dig(viaHook, 'hookSpecificOutput', 'permissionDecision'), 'deny');
});

test('init from a subfolder of a tracked project refuses through the real CLI too', (t) => {
  const root = approvedProject(t);
  const sub = join(root, 'packages', 'web');
  put(sub, 'index.js');
  const r = spawnSync(
    process.execPath,
    [join(import.meta.dirname, '..', 'scripts', 'phaseproof.mjs'), 'init'],
    { cwd: sub, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: '' } },
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /already tracked at/);
  assert.equal(existsSync(join(sub, '.phaseproof')), false);
});

test('init inside a tracked project refuses instead of nesting', (t) => {
  const root = approvedProject(t);
  const sub = join(root, 'phases');
  const r = cli(sub, 'init');
  assert.equal(r.code, 1);
  assert.match(r.err, /already tracked/);
  assert.equal(existsSync(join(sub, '.phaseproof')), false);
});

test('an unreadable state.json is a clear refusal that points at doctor', (t) => {
  for (const bad of ['{bad', '', 'null', '{"phase":1}']) {
    const root = tempProject(t);
    cli(root, 'init');
    put(root, '.phaseproof/state.json', bad);
    for (const cmd of ['status', 'approve', 'check', 'gate', 'next', 'block', 'report']) {
      const r = cli(root, cmd);
      assert.equal(r.code, 1, `${cmd} on ${JSON.stringify(bad)}`);
      assert.match(r.err, /state\.json.*doctor/, `${cmd} on ${JSON.stringify(bad)}`);
    }
    assert.match(reasonOf(write(root, 'src/a.js')), /doctor/);
  }
});

test('approve warns when there is no git history to compare against', (t) => {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "0"');
  put(root, 'phases/phase-01-otp/scope.md', '# Phase 01\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  assert.match(cli(root, 'approve', '01').out, /not a git repository.*git init/);
  git(root, 'init', '-q');
  assert.match(cli(root, 'approve', '01').out, /no commits yet/);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'init');
  assert.doesNotMatch(cli(root, 'approve', '01').out, /git init|no commits/);
  assert.notEqual(checked(readJson(approvalFile(root, '01'), null), isRecord)['base'], null);
});

test('a path to the project spelled through a symlink or another letter case is still inside it', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  const other = tempProject(t);
  const viaCase = root.toUpperCase();
  if (viaCase !== root && existsSync(viaCase)) {
    assert.equal(
      decide({ root, toolName: 'Write', toolInput: { file_path: join(viaCase, 'src/a.js') } })
        .allow,
      false,
    );
    assert.equal(
      decide({
        root,
        toolName: 'Write',
        toolInput: { file_path: join(viaCase, '.phaseproof/gates/phase-01.json') },
      }).allow,
      false,
    );
  }
  if (process.platform !== 'win32') {
    const link = join(other, 'link');
    symlinkSync(root, link);
    assert.equal(
      decide({ root, toolName: 'Write', toolInput: { file_path: join(link, 'src/a.js') } }).allow,
      false,
    );
    assert.equal(
      decide({
        root,
        toolName: 'Write',
        toolInput: { file_path: join(link, '.phaseproof/approvals/phase-01.json') },
      }).allow,
      false,
    );
  }
  assert.equal(
    decide({ root, toolName: 'Write', toolInput: { file_path: join(other, 'src/a.js') } }).allow,
    true,
  );
});
