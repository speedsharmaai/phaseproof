// What the order of the runs needs from the outside, and one command as it was first seen to pass.
import { hasPassed, linesOf, type Run } from './output';

export type Versions = ReadonlyMap<string, string>;

export type Bench = {
  // Writes these versions of files into the copy, runs the command, and puts the files back.
  readonly run: (command: string, versions: Versions, limitMs: number) => Promise<Run>;
  // The file parses as it is, and does not with this text.
  readonly breaksSyntax: (path: string, text: string) => Promise<boolean>;
  readonly now: () => number;
  readonly say: (what: string) => void;
};

export type Limits = {
  // For each of the two first runs of a command.
  readonly firstMs: number;
  // For the shortest later run.
  readonly leastMs: number;
  // When the time limit is over, as `now` gives it.
  readonly deadline: number;
};

export type Command = {
  readonly command: string;
  // The lines the two first runs printed.
  readonly noise: ReadonlySet<string>;
  readonly limitMs: number;
  readonly output: string;
};

export type Refused = { readonly reason: 'tests-fail' | 'tests-late'; readonly output: string };

const HANG_TIMES = 3;

type First = { readonly ms: number; readonly run: Run };

const firstRun = async (bench: Bench, command: string, limits: Limits): Promise<First> => {
  const started = bench.now();
  const run = await bench.run(command, new Map(), limits.firstMs);
  return { ms: bench.now() - started, run };
};

const refusalOf = (run: Run): Refused | null => {
  if (run.isLate) return { reason: 'tests-late', output: run.output };
  return hasPassed(run, new Set()) ? null : { reason: 'tests-fail', output: run.output };
};

// Twice with nothing undone, which the time limit does not cut off.
export const tryUnchanged = async (
  bench: Bench,
  command: string,
  limits: Limits,
): Promise<Command | Refused> => {
  bench.say('running the tests with nothing undone, 1 of 2');
  const one = await firstRun(bench, command, limits);
  const early = refusalOf(one.run);
  if (early) return early;
  bench.say('running the tests with nothing undone, 2 of 2');
  const two = await firstRun(bench, command, limits);
  const late = refusalOf(two.run);
  if (late) return late;
  const output = `${one.run.output}\n${two.run.output}`;
  const limitMs = Math.max(limits.leastMs, HANG_TIMES * Math.max(one.ms, two.ms));
  return { command, noise: new Set(linesOf(output)), limitMs, output };
};

export const isOver = (bench: Bench, { deadline }: Limits): boolean => bench.now() >= deadline;

type Timed = { readonly bench: Bench; readonly limits: Limits; readonly command: Command };

// Null where the time limit of the whole command cut the run off, or left no time to start it.
export const timedRun = async (
  { bench, limits, command }: Timed,
  versions: Versions,
): Promise<Run | null> => {
  const left = limits.deadline - bench.now();
  if (left <= 0) return null;
  const run = await bench.run(command.command, versions, Math.min(command.limitMs, left));
  return run.isLate && left < command.limitMs ? null : run;
};
