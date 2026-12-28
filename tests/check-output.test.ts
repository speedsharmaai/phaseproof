import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runChecks } from '../src/gate/io';
import { approvedProject, cli, isGone, tempProject, waitFor } from './helpers';
import { textValue } from '../src/kernel';
import { must } from './guards';

test('a failing check prints its output, not only its name', (t) => {
  const root = approvedProject(t, [
    "node -e \"console.error('expected ' + 3 + ' got ' + 4 + ' at sum.test.js:7'); process.exit(1)\"",
  ]);
  const r = cli(root, 'check');
  assert.equal(r.code, 1);
  assert.match(r.out, /\n {6}expected 3 got 4 at sum\.test\.js:7/);
});

test('a passing check stays one line', (t) => {
  const root = approvedProject(t, ["node -e \"console.log('lots of ' + 'noise')\""]);
  const { out } = cli(root, 'check');
  assert.equal(out.split('\n').length, 1);
  assert.doesNotMatch(out, /lots of noise/);
});

test('a check that hangs is stopped and reported, with what it started', async (t) => {
  const root = tempProject(t);
  const pidFile = join(root, 'pid');
  const [r] = runChecks(
    root,
    [
      `node -e "require('fs').writeFileSync('pid', String(process.pid)); setTimeout(() => {}, 60000)"; echo done`,
    ],
    1500,
  );
  assert.notEqual(must(r).code, 0);
  assert.match(textValue(r?.tail), /timed out after/);
  const pid = Number(readFileSync(pidFile, 'utf8'));
  assert.ok(await isGone(pid), 'the program the check started is still there');
});

test(
  'interrupting the CLI stops the check it was running',
  { skip: process.platform === 'win32' },
  async (t) => {
    const root = approvedProject(t, [
      `node -e "require('fs').writeFileSync('pid', String(process.pid)); setTimeout(() => {}, 30000)"`,
    ]);
    const cliProc = spawn(
      process.execPath,
      [join(import.meta.dirname, '..', 'scripts', 'phaseproof.mjs'), 'check'],
      {
        cwd: root,
        detached: true,
        stdio: 'ignore',
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
      },
    );
    const pidFile = join(root, 'pid');
    await waitFor(() => existsSync(pidFile), 30_000, 'the check writing its pid');
    const pid = Number(readFileSync(pidFile, 'utf8'));
    process.kill(-must(cliProc.pid), 'SIGINT');
    const running = () => {
      const ps = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
      if (ps.error) {
        try {
          process.kill(pid, 0);
          return true;
        } catch (error) {
          if (!(error instanceof Error)) throw error;
          return false;
        }
      }
      return ps.status === 0 && !ps.stdout.trim().startsWith('Z');
    };
    await waitFor(() => !running(), 15_000, 'the check being stopped');
  },
);
