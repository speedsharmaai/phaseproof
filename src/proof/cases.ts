// One test case of the report, and the cases that broke something on purpose.
import { field, listOf, textValue } from '../kernel';
import { evidenceOf, type Asset } from './evidence';
import type { CaseRead, Judged, ThreeRuns } from './gathered';
import type { Hide } from './hide';
import type { Case, Failure, Row, Status } from './model';
import { stepsOf } from './steps';

const rowsOf = (judged: Judged, hide: Hide): readonly Row[] => {
  const rows = (status: Row['status'], values: readonly unknown[] = []): readonly Row[] =>
    values.map((value) => ({
      name: hide.text(`${field(value, 'capture')}.${field(value, 'field')}`),
      status,
      before: hide.deep(field(value, 'before') ?? field(value, 'was')),
      after: hide.deep(field(value, 'after') ?? field(value, 'then')),
    }));
  return [
    ...rows('changed', judged.changed),
    ...rows('noisy', judged.noisy),
    ...rows('same', judged.same),
  ];
};

// The names the compare record lists as meant to change. A text answers `includes` as a list does.
export const namesListed = (listed: unknown): readonly unknown[] =>
  typeof listed === 'string' ? [...listed] : listOf(listed);

const isListed = (listed: unknown, name: unknown): boolean =>
  typeof listed === 'string' ? listed.includes(textValue(name)) : listOf(listed).includes(name);

type Outcome = readonly [Status, unknown];

const moved = (status: unknown, listed: boolean): Outcome => {
  if (status === 'noisy') {
    return [
      'noisy',
      'The old code gave different results on two runs, so a change here cannot be judged.',
    ];
  }
  if (status === 'changed' && !listed) {
    return [
      'unexpected',
      'The behaviour changed, and the plan for this phase does not say it should.',
    ];
  }
  if (status === 'unchanged' && listed) {
    return ['unexpected', 'The plan for this phase says this should change, and it did not.'];
  }
  const meant = 'It changed, as the plan for this phase says it should.';
  return ['passed', status === 'changed' ? meant : null];
};

const outcomeOf = ({ result, compared }: CaseRead, listed: boolean): Outcome => {
  if (!result.ok) return ['failed', 'A step failed on the new code.'];
  if (compared.status === 'failed') return ['failed', compared.note ?? 'A run failed.'];
  return moved(compared.status, listed);
};

const notesOf = ({ isAsRun, def, compared }: CaseRead): readonly unknown[] => {
  const now = def
    ? 'The scenario as it ran is no longer on disk. The title and steps below are read from sim/ as it is now.'
    : 'The scenario as it ran is no longer on disk.';
  const noted = compared.note && compared.status !== 'failed' ? [compared.note] : [];
  return [...(isAsRun ? [] : [now]), ...noted];
};

const duration = ({ result }: CaseRead): number =>
  result.steps.reduce((sum, step) => {
    const ms = step['ms'];
    return sum + (typeof ms === 'number' && Number.isFinite(ms) ? ms : 0);
  }, 0);

export type Context = { readonly runs: ThreeRuns; readonly listed: unknown; readonly hide: Hide };

export const caseOf = (read: CaseRead, { runs, listed, hide }: Context): Case<Asset> => {
  const { result, def, compared } = read;
  const { name } = result;
  const [status, reason] = outcomeOf(read, isListed(listed, name));
  const steps = stepsOf(read, hide);
  const beforeFailure = compared.status === 'failed' && result.ok ? compared.note : null;
  return {
    name: hide.text(name),
    title: hide.whole(field(def, 'title') ?? name),
    why: hide.whole(field(def, 'why') ?? ''),
    manual: listOf(field(def, 'manual') ?? []).map((line) => hide.whole(line)),
    status,
    reason,
    beforeFailure,
    ms: duration(read),
    steps,
    compare: { status: compared.status, rows: rowsOf(compared, hide) },
    ...evidenceOf(compared.screens, { runs, name, hide }),
    notes: notesOf(read),
  };
};

const UNDOING: readonly unknown[] = ['restore', 'start', 'resume', 'connect'];

const faultsIn = ({ steps }: Case<unknown>): Case['steps'] =>
  steps.filter(
    ({ asked }) => field(asked, 'kind') === 'fault' && !UNDOING.includes(field(asked, 'action')),
  );

export const failureRows = (cases: readonly Case<unknown>[]): readonly Failure[] =>
  cases
    .filter((found) => faultsIn(found).length)
    .map((found) => ({
      title: found.title,
      broken: faultsIn(found)
        .map((step) => step.says)
        .join(' '),
      expected: found.why,
      happened:
        found.status === 'passed'
          ? 'Every step held.'
          : (found.steps.find((step) => step.state === 'failed')?.happened ?? found.reason),
    }));
