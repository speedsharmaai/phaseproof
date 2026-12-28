import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { cli, put, tempProject } from './helpers';

const shipped = (file: string) => fileURLToPath(new URL(`../${file}`, import.meta.url));
const bare = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => name !== 'CLAUDE_PROJECT_DIR'),
);
const run = (file: string, cwd: string, args: readonly string[], env = {}) =>
  spawnSync(process.execPath, [shipped(file), ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...bare, ...env },
  });

test('the script works on the project Claude Code names, and the short name on the folder it is in', (t) => {
  const [named, here] = [tempProject(t), tempProject(t)];
  cli(named, 'init');
  const env = { CLAUDE_PROJECT_DIR: named };
  assert.match(run('scripts/phaseproof.mjs', here, ['status'], env).stdout, /phase\s+01/i);
  assert.doesNotMatch(run('scripts/phaseproof.mjs', here, ['status']).stdout, /phase\s+01/i);
  assert.doesNotMatch(run('bin/phaseproof.mjs', here, ['status'], env).stdout, /phase\s+01/i);
});

test('init is about the folder it is typed in, so below another project it is refused', (t) => {
  for (const file of ['bin/phaseproof.mjs', 'scripts/phaseproof.mjs']) {
    const parent = tempProject(t);
    cli(parent, 'init');
    const inner = join(parent, 'packages/inner');
    mkdirSync(inner, { recursive: true });
    const r = run(file, inner, ['init']);
    assert.equal(r.status, 1, file);
    assert.match(r.stderr, /already tracked at .*Run phaseproof from there/);
    assert.equal(existsSync(join(inner, '.phaseproof')), false);
  }
});

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return false;
  }
};

const until = async (isSo: () => boolean, tries = 200): Promise<boolean> => {
  if (isSo()) return true;
  if (tries === 0) return false;
  await sleep(50);
  return until(isSo, tries - 1);
};

// The gate is killed in a way it cannot answer; the check it started must not run on alone.
test(
  'a check stops when whoever started it is gone',
  { skip: process.platform === 'win32' },
  async (t) => {
    const root = tempProject(t);
    const pidFile = join(root, 'pid');
    put(
      root,
      'check.cjs',
      `require('node:fs').writeFileSync('pid', process.pid + ' '); setTimeout(() => {}, 60000);`,
    );
    put(
      root,
      'parent.cjs',
      `require('node:child_process').spawn(process.execPath, process.argv.slice(2), { stdio: 'ignore' }); setTimeout(() => {}, 60000);`,
    );
    const parent = spawn(
      process.execPath,
      [
        'parent.cjs',
        shipped('scripts/lib/run-check.mjs'),
        `"${process.execPath}" check.cjs`,
        '60000',
      ],
      { cwd: root, stdio: 'ignore' },
    );
    t.after(() => parent.kill('SIGKILL'));
    assert.ok(
      await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8').endsWith(' ')),
      'the check started',
    );
    const pid = Number(readFileSync(pidFile, 'utf8'));
    t.after(() => isAlive(pid) && process.kill(pid, 'SIGKILL'));
    parent.kill('SIGKILL');
    assert.ok(await until(() => !isAlive(pid)), 'the check is gone too');
  },
);
