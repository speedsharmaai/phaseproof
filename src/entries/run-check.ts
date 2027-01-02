// Runs one check command for the gate, and stops it, with everything it started, when it takes
// too long or when whoever started it goes away.
import { spawn, spawnSync } from 'node:child_process';
import { attempt } from '../kernel';

// `stop-left` also stops what a command that ended has left running.
const [command = '', limit, leftovers] = process.argv.slice(2);
const timeoutMs = Number(limit);
const isWindows = process.platform === 'win32';
const child = spawn(command, {
  shell: true,
  detached: !isWindows,
  stdio: ['ignore', 'inherit', 'inherit'],
});

// It fails when nothing of it is left, which is what was wanted.
const stopAll = (): void => {
  const { pid } = child;
  if (pid === undefined) return;
  attempt(() => {
    if (isWindows) spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-pid, 'SIGKILL');
  });
};

const timer = setTimeout(() => {
  const seconds = Math.round(timeoutMs / 1000);
  process.stderr.write(
    `\nphaseproof: timed out after ${seconds} s and was stopped, with everything it started\n`,
  );
  stopAll();
  process.exit(124);
}, timeoutMs);

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    stopAll();
    process.exit(130);
  });
}

const parent = process.ppid;
const watch = setInterval(() => {
  if (process.ppid !== parent) {
    stopAll();
    process.exit(1);
  }
}, 1000);

const settled = (): void => {
  clearTimeout(timer);
  clearInterval(watch);
};

child.on('error', (error) => {
  settled();
  process.stderr.write(`phaseproof: ${error.message}\n`);
  process.exit(1);
});
child.on('exit', (code) => {
  settled();
  if (leftovers === 'stop-left') stopAll();
  process.exit(code ?? 1);
});
