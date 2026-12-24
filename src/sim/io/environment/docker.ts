// The docker command line, as the simulation calls it: one client per project, handed on.
import { spawnSync, type SpawnSyncOptions, type SpawnSyncReturns } from 'node:child_process';
import { attempt } from '../../../kernel';
import { resolveProgram } from '../../../kernel/io';
import {
  DockerError,
  type DockerResult,
  type FakeDocker,
  type RunOptions,
} from '../../environment/docker-client';
import { runProgram } from './program';
import type { Stopper } from './stopper';

const SYNC_TIMEOUT_MS = 60_000;
const MAX_SYNC_BYTES = 64 * 1024 * 1024;

export type Docker = {
  readonly program: () => string;
  readonly sync: (args: readonly string[], timeoutMs?: number) => DockerResult;
  // Stopped by the stopper's signal unless given its own, and waited for by the cleanup.
  readonly run: (args: readonly string[], options?: RunOptions) => Promise<DockerResult>;
};

export type DockerSetup = {
  readonly root: string;
  readonly stopper: Stopper;
  // A phase that signed its simulation runs the program the owner approved, not the first one
  // on PATH.
  readonly pinned?: string | null;
  readonly fake?: FakeDocker | null;
};

const programOf = ({ root, pinned, fake }: DockerSetup): string => {
  if (fake) return 'docker';
  const path = pinned ?? resolveProgram(root, 'docker');
  if (!path) {
    throw new DockerError(
      'docker was not found on PATH. phaseproof drives the docker command and installs ' +
        'nothing: install Docker, then run this again',
    );
  }
  if (/\.(cmd|bat)$/i.test(path)) {
    throw new DockerError(
      `${path} is a .cmd or .bat file, which phaseproof does not run. Put docker.exe on PATH`,
    );
  }
  return path;
};

const killGroup = (pid: number): void => {
  // It fails when nothing of the group is left.
  attempt(() => process.kill(-pid, 'SIGKILL'));
};

type SyncCall = {
  readonly path: string;
  readonly args: readonly string[];
  readonly timeoutMs: number;
};

const spawnAndWait = ({ root }: DockerSetup, call: SyncCall) => {
  // Its own process group on POSIX: a Ctrl-C at the terminal reaches phaseproof, which decides
  // what to stop, and not this call. Windows keeps the shared console.
  const options = {
    cwd: root,
    encoding: 'utf8',
    timeout: call.timeoutMs,
    maxBuffer: MAX_SYNC_BYTES,
    windowsHide: true,
    detached: process.platform !== 'win32',
  } satisfies SpawnSyncOptions & { detached: boolean };
  return spawnSync(call.path, call.args, options);
};
const textOf = (result: SpawnSyncReturns<string>): DockerResult => ({
  status: result.status ?? 1,
  stdout: result.stdout ?? '',
  stderr: result.stderr ?? (result.error ? result.error.message : ''),
});

const syncCall = (setup: DockerSetup, args: readonly string[], timeoutMs: number): DockerResult => {
  const result = spawnAndWait(setup, { path: programOf(setup), args, timeoutMs });
  const isCut = Boolean(result.error || result.signal);
  if (result.pid && process.platform !== 'win32' && isCut) killGroup(result.pid);
  return textOf(result);
};

const startCall = async (
  setup: DockerSetup,
  args: readonly string[],
  options: RunOptions,
): Promise<DockerResult> => {
  if (setup.fake) return setup.fake.run(args, options);
  const signal = options.signal ?? setup.stopper.signal();
  return runProgram(programOf(setup), args, { cwd: setup.root, ...options, signal });
};

export const createDocker = (setup: DockerSetup): Docker => ({
  program: () => programOf(setup),
  sync: (args, timeoutMs = SYNC_TIMEOUT_MS) =>
    setup.fake ? setup.fake.sync(args) : syncCall(setup, args, timeoutMs),
  run: (args, options = {}) => setup.stopper.track(startCall(setup, args, options)),
});
