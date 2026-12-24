// Runs a reviewer's program, sends it the brief, and stops it when it takes too long.
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { attempt } from '../../kernel';

const KEPT_OUTPUT = 2_000_000;
const KEPT_ERRORS = 20_000;
const KILL_WAIT_MS = 1500;

export type Start = {
  readonly path: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly input: string;
  readonly timeoutMs: number;
};

export type Run = {
  readonly isLate: boolean;
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

// The end of what a stream has sent, without holding all of it.
type Tail = { readonly add: (chunk: unknown) => void; readonly text: () => string };

export const tail = (limit: number): Tail => {
  const chunks: string[] = [];
  const text = (): string => chunks.join('').slice(-limit);
  const add = (chunk: unknown): void => {
    chunks.push(String(chunk));
    if (chunks.length > 64) chunks.splice(0, chunks.length, text());
  };
  return { add, text };
};

const killTree = (child: ChildProcessWithoutNullStreams): void => {
  const killed = attempt(() => {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else process.kill(-Number(child.pid), 'SIGKILL');
  });
  if (!killed.ok) child.kill('SIGKILL');
};

const start = ({ path, args, cwd, env }: Start): ChildProcessWithoutNullStreams =>
  spawn(path, args, {
    cwd,
    env,
    detached: process.platform !== 'win32',
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

export const run = (wanted: Start): Promise<Run> =>
  new Promise((done, fail) => {
    const child = start(wanted);
    const stdout = tail(KEPT_OUTPUT);
    const stderr = tail(KEPT_ERRORS);
    const finish = (isLate: boolean, code: number | null): void =>
      done({ isLate, code, stdout: stdout.text(), stderr: stderr.text() });
    const closedInTime = (code: number | null): void => {
      clearTimeout(timer);
      finish(false, code);
    };
    const timer = setTimeout(() => {
      child.off('close', closedInTime).on('close', (code) => finish(true, code));
      killTree(child);
      // For a program that holds its output open past the kill.
      setTimeout(() => finish(true, null), KILL_WAIT_MS);
    }, wanted.timeoutMs);
    child.stdout.on('data', stdout.add);
    child.stderr.on('data', stderr.add);
    // A program may end without reading what it is sent.
    child.stdin.on('error', () => undefined);
    child.stdin.end(wanted.input);
    child.on('error', (error) => {
      clearTimeout(timer);
      fail(error);
    });
    child.on('close', closedInTime);
  });
