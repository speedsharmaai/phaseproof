import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { symlinkSync } from 'node:fs';
import { decide } from './gate-calls';
import { join } from 'node:path';
import { context } from '../src/cli/io/session';
import { cli, PASS, put, tempProject } from './helpers';
import { textValue } from '../src/kernel';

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

test(
  'a dangling symlink in phases/ neither crashes nor reopens code',
  { skip: process.platform === 'win32' },
  (t) => {
    const root = project(t);
    put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
    cli(root, 'approve');
    put(root, 'phases/phase-01-typo/scope.md', `${SCOPE}\nmore\n`);
    symlinkSync('/nonexistent', join(root, 'phases/phase-01-zlink'));
    assert.match(cli(root, 'status').out, /stale/);
    const d = decide({ root, toolName: 'Write', toolInput: { file_path: join(root, 'src/x.js') } });
    assert.equal(d.allow, false);
    assert.match(textValue(context(root)), /Code is closed/);
  },
);

test(
  'a looping symlink in phases/ neither crashes nor reopens code',
  { skip: process.platform === 'win32' },
  (t) => {
    const root = project(t);
    put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
    cli(root, 'approve');
    put(root, 'phases/phase-01-typo/scope.md', `${SCOPE}\nmore\n`);
    symlinkSync('phase-01-zz', join(root, 'phases/phase-01-zz'));
    assert.match(cli(root, 'status').out, /stale/);
    assert.equal(
      decide({ root, toolName: 'Write', toolInput: { file_path: join(root, 'src/x.js') } }).allow,
      false,
    );
  },
);
