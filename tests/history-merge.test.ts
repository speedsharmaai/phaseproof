import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { decide } from './gate-calls';
import { approvedProject, cli, tempProject } from './helpers';

const git = (root: string, ...args: string[]) =>
  spawnSync(
    'git',
    ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8' },
  );
const write = (root: string, rel: string) =>
  decide({ root, toolName: 'Write', toolInput: { file_path: join(root, rel) } });

test('init sets a union merge for the review history inside .phaseproof only', (t) => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  cli(root, 'init');
  assert.equal(existsSync(join(root, '.gitattributes')), false);
  const r = git(root, 'check-attr', 'merge', '--', '.phaseproof/runs/reviews.jsonl');
  assert.match(r.stdout, /merge: union/);
  assert.equal(write(root, '.phaseproof/.gitattributes').allow, false);
});

test('approve adds the union rule to a project made before it, and never writes through a symlink', (t) => {
  const root = approvedProject(t);
  rmSync(join(root, '.phaseproof/.gitattributes'));
  assert.equal(cli(root, 'approve', '01').code, 0);
  assert.match(readFileSync(join(root, '.phaseproof/.gitattributes'), 'utf8'), /merge=union/);
  if (process.platform === 'win32') return;
  rmSync(join(root, '.phaseproof/.gitattributes'));
  symlinkSync('gates/phase-01.json', join(root, '.phaseproof/.gitattributes'));
  cli(root, 'approve', '01');
  assert.equal(existsSync(join(root, '.phaseproof/gates/phase-01.json')), false);
});
