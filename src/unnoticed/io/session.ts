// One run of the command, from the copy to its removal, also when it is stopped by a signal.
import { join, relative } from 'node:path';
import { realpathSync } from 'node:fs';
import { CHECK_TIMEOUT_MS, outputTail } from '../../gate';
import { attempt, toForwardSlashes } from '../../kernel';
import type { Limits, Refused } from '../bench';
import { EMPTY_LOOK, lookAt, type Asked, type Look } from '../look';
import { benchIn } from './bench';
import { converterFor } from './converter';
import { makeCopy, type Copy } from './copy';
import { bringModules, modulesOnTheWay } from './modules';
import { commandEnv, runCommand, Stopped, type Places } from './runner';

const LEAST_RUN_MS = 5000;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

export type Options = Asked & {
  // The top of the repository, and where the paths of the files start, which the commands run in.
  readonly top: string;
  readonly root: string;
  readonly setup: string | null;
  readonly minutes: number;
  readonly say: (what: string) => void;
  // For a test: the limit of `--setup` and of each of the two first runs.
  readonly firstLimitMs?: number;
};

export type Outcome =
  | ({ readonly state: 'ran' } & Look)
  | {
      readonly state: 'refused';
      readonly reason: Refused['reason'] | 'setup-fails' | 'setup-late';
      // The last lines of the run that failed.
      readonly tail: string;
    }
  | { readonly state: 'stopped' };

type Session = {
  readonly options: Options;
  readonly copy: Copy;
  readonly limits: Limits;
  readonly below: string;
  readonly signal: AbortSignal;
};

const refused = (
  reason: Extract<Outcome, { state: 'refused' }>['reason'],
  output: string,
): Outcome => ({ state: 'refused', reason, tail: outputTail(output, undefined) });

const install = async (session: Session, env: NodeJS.ProcessEnv): Promise<Outcome | null> => {
  const { options, copy, limits, below, signal } = session;
  if (options.setup === null) return null;
  options.say('running --setup in the copy');
  const cwd = join(copy.folder, below);
  const limitMs = limits.firstMs;
  const run = await runCommand({ command: options.setup, cwd, env, limitMs, signal });
  if (run.isLate) return refused('setup-late', run.output);
  return run.code === 0 ? null : refused('setup-fails', run.output);
};

const inCopy = async (session: Session): Promise<Outcome> => {
  const { options, copy, limits, below, signal } = session;
  const { top, files, say } = options;
  const places: Places = { top, folder: copy.folder, temp: copy.temp };
  if (options.setup === null) {
    say('bringing node_modules into the copy');
    for (const path of modulesOnTheWay(top, below)) {
      await bringModules(join(top, path), join(copy.folder, path), process.platform);
    }
  }
  const env = commandEnv(places);
  const failed = await install(session, env);
  if (failed) return failed;
  // From the copy, where `--setup` may have installed what the project does not have.
  const convert = converterFor(copy.folder, join(copy.folder, below));
  const bench = benchIn({ copy, below, env, files, convert, signal, say });
  const look = await lookAt(bench, limits, options);
  // A parse check that the signal ended reads as a syntax error, and no run follows the last one.
  if (signal.aborted) throw new Stopped();
  return 'reason' in look ? refused(look.reason, look.output) : { state: 'ran', ...look };
};

// Ends the session when the process is told to end, and keeps writing to a closed terminal from
// ending it before the copy is gone. Returns how to take this back.
const watchSignals = (stop: AbortController): (() => void) => {
  const abort = (): void => stop.abort();
  const ignore = (): void => {};
  for (const signal of SIGNALS) process.on(signal, abort);
  for (const stream of [process.stdout, process.stderr]) stream.on('error', ignore);
  return () => {
    for (const signal of SIGNALS) process.off(signal, abort);
    for (const stream of [process.stdout, process.stderr]) stream.off('error', ignore);
  };
};

// git writes the top by its real path, and the root can come through a link.
const belowTop = (top: string, root: string): string =>
  toForwardSlashes(relative(realpathSync.native(top), realpathSync.native(root)));

const withCopy = async (options: Options, signal: AbortSignal): Promise<Outcome> => {
  const started = Date.now();
  const limits = {
    firstMs: options.firstLimitMs ?? CHECK_TIMEOUT_MS,
    leastMs: LEAST_RUN_MS,
    deadline: started + options.minutes * 60_000,
  };
  const below = belowTop(options.top, options.root);
  const modules = modulesOnTheWay(options.top, below);
  options.say('copying the project');
  const copy = makeCopy(options.top, modules);
  try {
    return await inCopy({ options, copy, limits, below, signal });
  } finally {
    copy.remove();
  }
};

// With no part there is nothing to try, and no test runs.
export const runUnnoticed = async (options: Options): Promise<Outcome> => {
  if (options.files.every(({ parts }) => parts.length === 0)) {
    return { state: 'ran', ...EMPTY_LOOK };
  }
  const stop = new AbortController();
  const unwatch = watchSignals(stop);
  const say = (what: string): void => void attempt(() => options.say(what));
  try {
    return await withCopy({ ...options, say }, stop.signal);
  } catch (error) {
    if (error instanceof Stopped) return { state: 'stopped' };
    throw error;
  } finally {
    unwatch();
  }
};
