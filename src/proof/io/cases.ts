// What each case needs from the runs' caches.
import { join } from 'node:path';
import { attempt, parseJson, readOrDefault, sha256 } from '../../kernel';
import { readText } from '../../kernel/io';
import type { Manifest, ScenarioEnd } from '../../sim';
import { captures, compareScenario } from '../../sim/io';
import type { CaseRead, Judged, StoredRun, ThreeRuns } from '../gathered';
import { field, textValue } from '../stored';

// A file of a run's cache, only if it is still what the run recorded.
type Kept = { readonly scenario: string; readonly file: string; readonly hash: unknown };

const kept = (run: StoredRun, { scenario, file, hash }: Kept): unknown => {
  const text = readText(join(run.dir, scenario, file));
  if (text === null || sha256(text) !== hash) return null;
  return readOrDefault(() => parseJson(text), null);
};

export type Sources = {
  readonly runs: ThreeRuns;
  // The scenarios as sim/ has them now, by name.
  readonly current: ReadonlyMap<string, unknown>;
  readonly noise: NonNullable<Manifest['noise']>;
  // What the compare record stored for each scenario.
  readonly stored: ReadonlyMap<unknown, unknown>;
};

const areReadable = (runs: ThreeRuns, name: string): boolean =>
  runs.every((run) => attempt(() => captures(run, name)).ok);

const judged = ({ runs, noise, stored }: Sources, name: string): Judged => {
  try {
    return compareScenario(name, runs, noise);
  } catch (error) {
    if (areReadable(runs, name)) throw error;
    const before = stored.get(name);
    return {
      name,
      status: field(before, 'status') ?? 'failed',
      note: 'The values the runs saw are no longer on disk as recorded, so they are not shown.',
      changed: [],
      screens: field(before, 'screens'),
    };
  }
};

const detailsOf = (run: StoredRun, result: ScenarioEnd): ReadonlyMap<unknown, unknown> =>
  new Map(
    result.steps.map((step) => {
      const label = step['label'];
      const file = `${label}.json`;
      return [label, kept(run, { scenario: result.name, file, hash: step['hash'] })];
    }),
  );

export const readCase = (result: ScenarioEnd, sources: Sources): CaseRead => {
  const [, , after] = sources.runs;
  const name = textValue(result.name);
  const asRun = kept(after, { scenario: name, file: 'scenario.json', hash: result.def });
  const def = asRun || (sources.current.get(name) ?? null);
  const compared = judged(sources, name);
  return { result, def, isAsRun: Boolean(asRun), compared, details: detailsOf(after, result) };
};
