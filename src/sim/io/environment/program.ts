// Runs a program the way docker is run: in its own process group, killed whole on a timeout, an
// abort or too much output, and over only when it has exited. A host-mode browser run uses it too,
// so there is one way to run and stop a child.
import { spawn, type ChildProcess } from 'node:child_process';
import { attempt, setField } from '../../../kernel';
import type { CutReason, DockerResult, RunOptions } from '../../environment/docker-client';

export const KILL_AFTER_MS = 2000;
export const SETTLE_AFTER_EXIT_MS = 1500;
const DEFAULT_TIMEOUT_MS = 600_000;

// A docker program can be a launcher whose real work is done by children in its group (Docker
// Desktop's is), so every kill goes to the whole group. Windows has no groups here.
const killTree = (child: ChildProcess, signal: NodeJS.Signals): void => {
  // It fails when the program is already gone.
  attempt(() => {
    if (process.platform === 'win32' || child.pid === undefined) child.kill(signal);
    else process.kill(-child.pid, signal);
  });
};

type Output = { readonly add: (chunk: unknown) => number; readonly text: () => string };

// Keeps what a stream sent and answers how long it is so far.
const output = (): Output => {
  const parts: string[] = [];
  const sofar = { length: 0 };
  return {
    add: (chunk) => {
      const text = String(chunk);
      parts.push(text);
      setField(sofar, 'length', sofar.length + text.length);
      return sofar.length;
    },
    text: () => parts.join(''),
  };
};

type Running = {
  readonly child: ChildProcess;
  readonly stdout: Output;
  readonly stderr: Output;
  // Why it was stopped, the latest time it was.
  readonly stopped: { cut?: CutReason };
  readonly killed: AbortController;
};

// Asks the process to stop, and then makes it.
const stopRunning = ({ child, killed }: Running): void => {
  killed.abort();
  killTree(child, 'SIGTERM');
  setTimeout(() => killTree(child, 'SIGKILL'), KILL_AFTER_MS).unref();
};

const cutFor = (running: Running, reason: CutReason): void => {
  setField(running.stopped, 'cut', reason);
  stopRunning(running);
};

const answer = (running: Running, code: number | null): DockerResult => {
  const { cut } = running.stopped;
  const stdout = running.stdout.text();
  const stderr = running.stderr.text();
  return { status: code ?? 1, stdout, stderr, ...(cut ? { cut } : {}) };
};

const listen = (running: Running, options: RunOptions, over: (result: DockerResult) => void) => {
  const { child } = running;
  const maxBytes = options.maxBytes ?? Infinity;
  const timer = setTimeout(
    () => cutFor(running, 'timeout'),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  const finish = (code: number | null): void => {
    clearTimeout(timer);
    over(answer(running, code));
  };
  child.stdout?.on('data', (chunk) => {
    if (running.stdout.add(chunk) > maxBytes) cutFor(running, 'too-large');
  });
  child.stderr?.on('data', (chunk) => running.stderr.add(chunk));
  child.on('error', (error) => {
    if (child.pid !== undefined) return;
    clearTimeout(timer);
    const { stdout, stderr } = running;
    over({ status: 1, stdout: stdout.text(), stderr: stderr.text() + error.message });
  });
  child.on('close', finish);
  // A grandchild that still holds the pipes keeps 'close' from coming: after a kill, give the
  // output a moment and go on. A call that ended on its own is read to the end of its output.
  child.on('exit', (code) => {
    if (running.killed.signal.aborted) {
      setTimeout(() => finish(code), SETTLE_AFTER_EXIT_MS).unref();
    }
  });
};

export const runProgram = (
  path: string,
  args: readonly string[],
  options: RunOptions,
): Promise<DockerResult> =>
  new Promise((over) => {
    const child = spawn(path, args, {
      cwd: options.cwd,
      env: options.env,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const running: Running = {
      child,
      stdout: output(),
      stderr: output(),
      stopped: {},
      killed: new AbortController(),
    };
    const abort = (): void => stopRunning(running);
    // Its process number may be another program's by the time the run is stopped.
    listen(running, options, (result) => {
      options.signal?.removeEventListener('abort', abort);
      over(result);
    });
    if (options.signal?.aborted) abort();
    else options.signal?.addEventListener('abort', abort, { once: true });
  });
