import { spawn, spawnSync } from 'node:child_process';
import { resolveProgram } from '../providers.mjs';
import { abortSignal, track } from './signals.mjs';

export const KILL_AFTER_MS = 2000;
export class DockerError extends Error {}

let fake = null;
let pinned = null;
// A phase that signed its simulation runs the docker program the owner approved, not the first one on PATH.
export function usePinnedProgram(path) {
  pinned = path;
  return () => {
    pinned = null;
  };
}
export function useDocker(fn) {
  const before = fake;
  fake = fn;
  return () => {
    fake = before;
  };
}

export function dockerProgram(root) {
  if (fake) return 'docker';
  const path = pinned ?? resolveProgram(root, 'docker');
  if (!path) throw new DockerError('docker was not found on PATH. phaseproof drives the docker command and installs nothing: install Docker, then run this again');
  if (/\.(cmd|bat)$/i.test(path)) throw new DockerError(`${path} is a .cmd or .bat file, which phaseproof does not run. Put docker.exe on PATH`);
  return path;
}

// A docker program can be a launcher whose real work is done by children in its group (Docker Desktop's is): every kill goes to the whole group.
// Windows has no groups here and keeps signalling the one process.
function killTree(child, sig) {
  try {
    if (process.platform === 'win32' || child.pid === undefined) child.kill(sig);
    else process.kill(-child.pid, sig);
  } catch {
    // already gone (ESRCH)
  }
}
export const SETTLE_AFTER_EXIT_MS = 1500;

export function dockerSync(root, args, { timeout = 60000 } = {}) {
  if (fake) return fake(args);
  // Its own process group on POSIX: a Ctrl-C at the terminal reaches phaseproof, which decides what to stop, and not this call. Windows keeps the shared console.
  const r = spawnSync(dockerProgram(root), args, { cwd: root, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true, detached: process.platform !== 'win32' });
  if (r.pid && process.platform !== 'win32' && (r.error || r.signal)) {
    try {
      process.kill(-r.pid, 'SIGKILL');
    } catch {
      // nothing of the group is left
    }
  }
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? r.error.message : '') };
}

export function dockerRun(root, args, options) {
  return track(runDocker(root, args, options));
}

// With no signal of its own a call is stopped by the registry's, so the cleanup can stop and wait for it.
async function runDocker(root, args, options = {}) {
  if (fake) return fake(args, options);
  return runProgram(dockerProgram(root), args, { cwd: root, ...options });
}

// Any program, the way docker is run: its own process group, killed whole on a timeout, an abort or too much output, and over only when it has exited.
// A host-mode browser run uses it too, so there is one way to run and stop a child.
export function runProgram(path, args, { cwd, env, timeout = 600000, signal = abortSignal(), maxBytes = Infinity } = {}) {
  return new Promise((resolve) => {
    const child = spawn(path, args, { cwd, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let cut = null;
    const timer = setTimeout(() => {
      cut = 'timeout';
      stop();
    }, timeout);
    child.stdout.on('data', (d) => {
      stdout += d;
      if (stdout.length > maxBytes) {
        cut = 'too-large';
        stop();
      }
    });
    child.stderr.on('data', (d) => (stderr += d));
    // An abort asks the process to stop and then makes it; the call is over only when the process has exited, not when the abort was sent.
    let killed = false;
    const stop = () => {
      killed = true;
      killTree(child, 'SIGTERM');
      setTimeout(() => killTree(child, 'SIGKILL'), KILL_AFTER_MS).unref();
    };
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
    child.on('error', (e) => {
      if (child.pid === undefined) {
        clearTimeout(timer);
        resolve({ status: 1, stdout, stderr: stderr + e.message });
      }
    });
    let over = false;
    const finish = (code) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      resolve({ status: code ?? 1, stdout, stderr, ...(cut ? { cut } : {}) });
    };
    child.on('close', finish);
    // A grandchild that still holds the pipes keeps 'close' from coming: once the group was killed and the program has exited, give the output a moment and go on.
    // Only after a kill: a call that ended on its own is read to the end of its output, however late the last of it arrives.
    child.on('exit', (code) => killed && setTimeout(() => finish(code), SETTLE_AFTER_EXIT_MS).unref());
  });
}

export const tail = (text, n = 20) => String(text).trim().split('\n').slice(-n).join('\n');
