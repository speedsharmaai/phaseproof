// Which runs of a phase keep their evidence. "Newest" is the place in the list, which only grows at
// its end: two runs in the same millisecond are not ordered by a clock.
import { isRecord } from '../../kernel';
import { KEEP_RUNS } from './evidence';

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export type Run = Readonly<Record<string, unknown>> & { readonly run: string };

const isRun = (entry: unknown): entry is Run =>
  isRecord(entry) && typeof entry['run'] === 'string' && RUN_ID.test(entry['run']);

export const listedRuns = (saved: unknown): readonly Run[] => {
  const list = saved ?? [];
  if (!Array.isArray(list)) throw new TypeError('the list of runs with evidence is not a list');
  return list.filter(isRun);
};

export type Kept = {
  readonly phase: string;
  readonly run: string;
  readonly protect: readonly string[];
};

export type Retention = {
  readonly list: readonly Run[];
  // The runs whose evidence goes.
  readonly old: readonly string[];
};

export const retain = (runs: readonly Run[], { phase, run, protect }: Kept): Retention => {
  const all = runs.some((each) => each.run === run) ? runs : [...runs, { phase, run }];
  const mine = all.filter((each) => each['phase'] === phase);
  const old = mine
    .slice(0, Math.max(0, mine.length - KEEP_RUNS))
    .map((each) => each.run)
    .filter((each) => !protect.includes(each));
  return { list: all.filter((each) => !old.includes(each.run)), old };
};
