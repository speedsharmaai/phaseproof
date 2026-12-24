// Whether one scenario changed between the code before and the code after.
import { isDeepStrictEqual } from 'node:util';
import type { Manifest } from '../environment/manifest-types';
import { normalise } from './calls';
import type { Captures } from './captures';
import type { Screen, Three } from './screens';

type Noise = NonNullable<Manifest['noise']>;

export type Noisy = {
  readonly capture: string;
  readonly field: string;
  readonly was: unknown;
  readonly then: unknown;
};

export type Value = {
  readonly capture: string;
  readonly field: string;
  readonly before: unknown;
  readonly after: unknown;
};

export type Verdict = {
  readonly name: string;
  readonly status: 'failed' | 'noisy' | 'changed' | 'unchanged';
  readonly note?: string;
  readonly changed: readonly Value[];
  readonly noisy: readonly Noisy[];
  readonly same?: readonly Value[];
  readonly screens?: readonly Screen[];
};

const ROLES = ['before', 'before (second run)', 'after'] as const;

// The first of the three runs in which the scenario did not pass.
export const failedIn = (name: string, runs: Three): Verdict | null => {
  const found = runs.map((run, i) => ({
    scenario: run.record.scenarios.find((ran) => ran.name === name),
    role: ROLES[i],
  }));
  const bad = found.find(({ scenario }) => !scenario?.ok);
  if (!bad) return null;
  const step = bad.scenario?.steps.find((ran) => !ran.ok);
  const why = bad.scenario
    ? `step ${String(step?.['n'])} failed (${String(step?.['why'])})`
    : 'the scenario did not run';
  return { name, status: 'failed', note: `${bad.role} run: ${why}`, changed: [], noisy: [] };
};

const fieldsOf = (value: unknown): readonly string[] => Object.keys(Object(value ?? {}));

const fieldOf = (value: unknown, field: string): unknown => {
  if (value === null || value === undefined) return undefined;
  const fields: Readonly<Record<string, unknown>> = Object(value);
  return fields[field];
};

type Field = {
  readonly capture: string;
  readonly field: string;
  readonly values: readonly [unknown, unknown, unknown];
};

const fieldsSeen = ([c1, c2, c3]: readonly [Captures, Captures, Captures]): readonly Field[] =>
  Object.keys(c3).flatMap((capture) => {
    const names = new Set([c1, c2, c3].flatMap((captures) => fieldsOf(captures[capture])));
    return [...names].map((field) => ({
      capture,
      field,
      values: [
        fieldOf(c1[capture], field),
        fieldOf(c2[capture], field),
        fieldOf(c3[capture], field),
      ] as const,
    }));
  });

type Sorted = {
  readonly changed: Value[];
  readonly noisy: Noisy[];
  readonly same: Value[];
};

export type Compared = {
  readonly name: string;
  readonly captures: readonly [Captures, Captures, Captures];
  readonly screens: readonly Screen[];
};

const sorted = ({ name, captures }: Compared, rules: Noise): Sorted => {
  const out: Sorted = { changed: [], noisy: [], same: [] };
  for (const { capture, field, values } of fieldsSeen(captures)) {
    const rule = rules.find(
      (one) => one.scenario === name && one.capture === capture && one.field === field,
    );
    if (rule?.rule === 'ignore') continue;
    const [x, y, z] = values.map((value) => normalise(value, rule));
    if (!isDeepStrictEqual(x, y)) out.noisy.push({ capture, field, was: x, then: y });
    else if (!isDeepStrictEqual(x, z)) out.changed.push({ capture, field, before: x, after: z });
    else out.same.push({ capture, field, before: x, after: z });
  }
  return out;
};

export const verdictOf = (compared: Compared, rules: Noise): Verdict => {
  const { name, screens } = compared;
  const { changed, noisy, same } = sorted(compared, rules);
  const isNoisy = noisy.length > 0 || screens.some((screen) => screen.status === 'noisy');
  const hasMoved = screens.some((screen) => ['changed', 'new', 'gone'].includes(screen.status));
  const moved = changed.length > 0 || hasMoved ? 'changed' : 'unchanged';
  const status = isNoisy ? 'noisy' : moved;
  return { name, status, changed, noisy, same, ...(screens.length ? { screens } : {}) };
};
