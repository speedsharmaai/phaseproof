// Reads every file in sim/scenarios, strictly.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, isRecord, parseJson } from '../../../kernel';
import type { Manifest } from '../../environment/manifest-types';
import { LIMITS, NAME, SCENARIOS } from '../../scenarios/limits';
import type { Loaded } from '../../scenarios/noise';
import { checkScenario, formatScenarioProblems, ScenarioError } from '../../scenarios/scenario';
import type { Listed } from '../../scenarios/step-values';

const namesIn = (root: string): readonly string[] => {
  // No folder: the caller says what is missing.
  const read = attempt(() => readdirSync(join(root, SCENARIOS)));
  const names = read.ok ? read.value : [];
  return names.filter((name) => name.endsWith('.json')).sort();
};

const parsed = (path: string, file: string): unknown => {
  const text = readFileSync(path, 'utf8');
  try {
    return parseJson(text);
  } catch (error) {
    const why = error instanceof RangeError ? 'is nested too deeply' : 'is not valid JSON';
    throw new ScenarioError(`${file}: file: ${why}`, { cause: error });
  }
};

const load = (root: string, file: string, listed: Listed): Loaded => {
  const rel = `${SCENARIOS}/${file}`;
  const name = file.slice(0, -'.json'.length);
  const path = join(root, rel);
  const stats = lstatSync(path);
  if (!stats.isFile() || stats.size > LIMITS.bytes) {
    throw new ScenarioError(
      `${rel}: file: must be a plain file of at most ${LIMITS.bytes / 1024} KB`,
    );
  }
  if (!NAME.test(name)) {
    throw new ScenarioError(`${rel}: file: the name must be lower-case letters, digits and "-"`);
  }
  const scenario = parsed(path, rel);
  const problems = checkScenario(scenario, listed);
  if (problems.length || !isRecord(scenario)) {
    throw new ScenarioError(formatScenarioProblems(rel, problems));
  }
  return { name, file: rel, scenario };
};

type Outcome =
  | { readonly kind: 'loaded'; readonly found: Loaded }
  | { readonly kind: 'refused'; readonly line: string };

const outcomeOf = (root: string, file: string, listed: Listed): Outcome => {
  try {
    return { kind: 'loaded', found: load(root, file, listed) };
  } catch (error) {
    if (error instanceof ScenarioError) return { kind: 'refused', line: error.message };
    const why = error instanceof RangeError ? 'is nested too deeply' : 'cannot be read';
    return { kind: 'refused', line: `${SCENARIOS}/${file}: file: ${why}` };
  }
};

// Throws ScenarioError with all the problems.
export const loadScenarios = (root: string, manifest: Manifest): readonly Loaded[] => {
  const listed = {
    door: manifest.door ?? {},
    mocks: manifest.mocks ?? {},
    services: manifest.services ?? {},
    browser: manifest.browser,
  };
  const names = namesIn(root);
  if (names.length > LIMITS.files) {
    throw new ScenarioError(`${SCENARIOS}: files: more than ${LIMITS.files} scenarios`);
  }
  const outcomes = names.map((file) => outcomeOf(root, file, listed));
  const lines = outcomes.flatMap((outcome) => (outcome.kind === 'refused' ? [outcome.line] : []));
  if (lines.length) throw new ScenarioError(lines.join('\n'));
  return outcomes.flatMap((outcome) => (outcome.kind === 'loaded' ? [outcome.found] : []));
};
