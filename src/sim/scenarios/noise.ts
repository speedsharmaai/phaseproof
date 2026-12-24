// Noise rules name one scenario, one capture and one field. Checking that they do needs the
// scenarios, so it runs where both are read.
import { isRecord } from '../../kernel';
import type { Manifest } from '../environment/manifest-types';
import { propertyOf } from './property';

export type Loaded = {
  readonly name: string;
  readonly file: string;
  readonly scenario: Readonly<Record<string, unknown>>;
};

type Rule = NonNullable<Manifest['noise']>[number];

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

// The fields kept by the capture a rule names, or null when no scenario makes it.
const keptBy = (rule: Rule, scenarios: readonly Loaded[]): object | null => {
  const found = scenarios.find((each) => each.name === rule.scenario)?.scenario;
  const steps = [...listOf(found?.['steps']), ...listOf(found?.['cleanup'])];
  const step = steps.find((each) => {
    const capture = propertyOf(each, 'capture');
    return propertyOf(capture, 'name') === rule.capture && isRecord(each);
  });
  const pick = propertyOf(propertyOf(step, 'capture'), 'pick');
  return step === undefined ? null : new Object(pick);
};

const keyOf = (rule: Rule): string => `${rule.scenario}/${rule.capture}`;

const ruleLine = (rule: Rule, index: number, pick: object | null): readonly string[] => {
  if (!pick)
    return [`sim/sim.json: noise.${index}.capture: names a capture that no scenario makes`];
  if (Object.hasOwn(pick, String(rule.field))) return [];
  return [`sim/sim.json: noise.${index}.field: is not one of the fields that capture keeps`];
};

// Captures whose every field is ignored.
const hiddenLines = (rules: readonly Rule[], scenarios: readonly Loaded[]): readonly string[] => {
  const ignored = rules.filter(
    (rule) =>
      rule.rule === 'ignore' && Object.hasOwn(keptBy(rule, scenarios) ?? {}, String(rule.field)),
  );
  const byCapture = new Map(ignored.map((rule) => [keyOf(rule), rule]));
  return [...byCapture].flatMap(([key, rule]) => {
    const fields: ReadonlySet<unknown> = new Set(
      ignored.filter((other) => keyOf(other) === key).map((other) => other.field),
    );
    const isAll = Object.keys(keptBy(rule, scenarios) ?? {}).every((field) => fields.has(field));
    if (!isAll) return [];
    return [
      `sim/sim.json: noise: the rules for ${key} ignore every field it keeps, which hides the ` +
        'whole capture',
    ];
  });
};

export const checkNoiseAgainst = (
  manifest: Manifest,
  scenarios: readonly Loaded[],
): readonly string[] => {
  const rules = manifest.noise ?? [];
  return [
    ...rules.flatMap((rule, index) => ruleLine(rule, index, keptBy(rule, scenarios))),
    ...hiddenLines(rules, scenarios),
  ];
};
