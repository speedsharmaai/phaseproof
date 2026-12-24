// A scenario file, checked as a whole. Every message is a fixed sentence and the key it is about.
import { isRecord } from '../../kernel';
import { LIMITS, SCENARIO_KEYS } from './limits';
import { stepFound } from './step';
import { captureBroken, captureName } from './step-capture';
import type { Listed } from './step-values';
import { at, isText, when, type Broken, type Found } from './values';

export class ScenarioError extends Error {}

type Scenario = Readonly<Record<string, unknown>>;

const isManual = (manual: unknown): boolean =>
  Array.isArray(manual) &&
  manual.length > 0 &&
  manual.length <= LIMITS.manual &&
  manual.every((line: unknown) => isText(line, 300));

const headBroken = (scenario: Scenario): readonly Broken[] => [
  ...when(
    Object.keys(scenario).some((key) => !SCENARIO_KEYS.includes(key)),
    'keys',
    'a key that is not part of a scenario',
  ),
  ...when(!isText(scenario['title'], 120), 'title', 'is missing'),
  ...when(
    !isText(scenario['why'], 400),
    'why',
    'is missing: one line on why this scenario matters',
  ),
  ...when(
    !isManual(scenario['manual']),
    'manual',
    'is missing: the steps a person follows to check this by hand, in plain words',
  ),
];

const listedSteps = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

const countBroken = (steps: readonly unknown[], cleanup: unknown): readonly Broken[] => [
  ...when(
    !steps.length || steps.length > LIMITS.steps,
    'steps',
    `needs 1 to ${LIMITS.steps} steps`,
  ),
  ...when(
    !Array.isArray(cleanup) || cleanup.length > LIMITS.cleanup,
    'cleanup',
    `must be a list of at most ${LIMITS.cleanup} steps`,
  ),
];

export const checkScenario = (scenario: unknown, listed: Listed): readonly Found[] => {
  if (!isRecord(scenario)) {
    return at('file', [['scenario', 'must hold one JSON object']]);
  }
  const steps = listedSteps(scenario['steps']);
  const cleanup = scenario['cleanup'] === undefined ? [] : scenario['cleanup'];
  const all = [...steps, ...listedSteps(cleanup)];
  // Where each capture name is first made.
  const names = all.map((step, index) => [captureName(step), index] as const);
  const madeAt = new Map([...names].reverse());
  const found = all.flatMap((step, index) => {
    const label =
      index < steps.length ? `step ${index + 1}` : `cleanup ${index - steps.length + 1}`;
    const isEarlier = (name: string): boolean => (madeAt.get(name) ?? index) < index;
    const context = { ...listed, isEarlier };
    return [
      ...stepFound(step, context, { label, isPoll: false }),
      ...at(label, captureBroken(step, isEarlier)),
    ];
  });
  const head = [...headBroken(scenario), ...countBroken(steps, cleanup)];
  return [...at('file', head), ...found];
};

export const formatScenarioProblems = (file: string, problems: readonly Found[]): string =>
  problems.map(({ at: place, key, message }) => `${file}: ${place}: ${key}: ${message}`).join('\n');
