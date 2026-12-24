// What `sim compare` says about each scenario, and what keeps the comparison from holding.
import type { RunRecord } from '../scenarios/run-record';
import type { Screen } from './screens';
import type { Verdict } from './verdict';

const show = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : JSON.stringify(value);

const screenLine = (scenario: string, screen: Screen): string => {
  const image = screen.diff ? `  difference image: ${screen.diff}` : '';
  const noise =
    screen.status === 'noisy' ? '  it differs between two runs of the same before image' : '';
  return `${scenario} / ${String(screen.name)}: ${screen.status}${image}${noise}`;
};

const noisyLines = ({ name, noisy }: Verdict): readonly string[] => [
  `${name}: noisy`,
  ...noisy.map(
    (field) =>
      `  ${field.capture}.${field.field} differs between two runs of the same before image: ` +
      `${show(field.was)} then ${show(field.then)}. A noise rule in sim/sim.json may cover ` +
      'it, the narrowest one',
  ),
];

const changedLines = ({ name, changed }: Verdict): readonly string[] => {
  const [only] = changed;
  if (only && changed.length === 1) {
    return [`${name}: changed  before ${show(only.before)}  after ${show(only.after)}`];
  }
  return [
    `${name}: changed`,
    ...changed.map(
      ({ capture, field, before, after }) =>
        `  ${capture}.${field}  before ${show(before)}  after ${show(after)}`,
    ),
  ];
};

const captureLines = (verdict: Verdict): readonly string[] => {
  const { name, status, note } = verdict;
  if (status === 'failed') return [`${name}: FAILED  ${String(note)}`];
  if (status === 'unchanged') return [`${name}: unchanged`];
  return status === 'noisy' ? noisyLines(verdict) : changedLines(verdict);
};

export const describe = (verdict: Verdict): readonly string[] => [
  ...captureLines(verdict),
  ...(verdict.screens ?? []).map((screen) => screenLine(verdict.name, screen)),
];

const unfit = ({ name, status, note }: Verdict, listed: readonly string[]): readonly string[] => {
  if (status === 'failed') return [`${name} did not pass: ${String(note)}`];
  if (status === 'noisy') return [`${name} is noisy, so a change in it cannot be trusted`];
  if (status === 'changed' && !listed.includes(name)) {
    return [`${name} changed, and **Changes behaviour:** in the scope does not list it`];
  }
  return [];
};

const listedWrongly = (results: readonly Verdict[], name: string): readonly string[] => {
  const found = results.find((verdict) => verdict.name === name);
  if (!found) return [`**Changes behaviour:** lists ${name}, which is not a scenario that ran`];
  return found.status === 'unchanged'
    ? [`${name} is listed under **Changes behaviour:** and did not change`]
    : [];
};

export const judge = (
  results: readonly Verdict[],
  listed: readonly string[],
  runs: readonly { readonly record: RunRecord }[],
): readonly string[] => [
  ...results.flatMap((verdict) => unfit(verdict, listed)),
  ...listed.flatMap((name) => listedWrongly(results, name)),
  ...runs
    .filter(({ record }) => !record.counts)
    .map(
      ({ record }) =>
        `the ${record.role} run ${record.run} cannot count as proof: ${record.why.join('; ')}`,
    ),
];
