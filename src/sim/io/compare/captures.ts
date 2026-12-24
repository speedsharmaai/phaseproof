// What a run kept under each capture name, read back from cache/ and checked against the hash in
// its record.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseJson, sha256 } from '../../../kernel';
import type { Manifest } from '../../environment/manifest-types';
import { SimRefusal } from '../../environment/refusal';
import type { Captures, Run } from '../../compare/captures';
import { compareScreens, type Three } from '../../compare/screens';
import { failedIn, verdictOf, type Verdict } from '../../compare/verdict';
import { propertyOf } from '../../scenarios/property';
import type { StepEnd } from '../../scenarios/run-record';

const seenBy = (folder: string, scenario: string, step: StepEnd): unknown => {
  const text = (): string => {
    try {
      return readFileSync(join(folder, `${String(step['label'])}.json`), 'utf8');
    } catch (error) {
      throw new SimRefusal(
        `what ${scenario} step ${String(step['n'])} saw is missing from .phaseproof/cache/sim/. Run it again`,
        { cause: error },
      );
    }
  };
  const found = text();
  if (sha256(found) !== step['hash']) {
    throw new SimRefusal(
      `what ${scenario} step ${String(step['n'])} saw does not match the hash in its record, so it was ` +
        'changed after the run. Run it again',
    );
  }
  const kept = parseJson(found);
  if (kept === null) throw new TypeError(`a step of ${scenario} saw nothing`);
  return propertyOf(kept, 'capture') ?? {};
};

export const captures = (run: Run, scenario: string): Captures => {
  const found = run.record.scenarios.find((ran) => ran.name === scenario);
  const out: Record<string, unknown> = {};
  for (const step of found?.steps ?? []) {
    const name = step['capture'];
    if (!name) continue;
    Object.assign(out, { [String(name)]: seenBy(join(run.dir, scenario), scenario, step) });
  }
  return out;
};

export const compareScenario = (
  name: string,
  runs: Three,
  rules: NonNullable<Manifest['noise']>,
): Verdict => {
  const failed = failedIn(name, runs);
  if (failed) return failed;
  const [b1, b2, a] = runs;
  const seen = [captures(b1, name), captures(b2, name), captures(a, name)] as const;
  return verdictOf({ name, captures: seen, screens: compareScreens(name, runs) }, rules);
};
