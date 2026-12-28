// The steps of one case: what was asked of each, and what it saw.
import { field, listOf, needed, textValue } from '../kernel';
import type { CaseRead } from './gathered';
import type { Hide } from './hide';
import type { Step } from './model';
import { expected, happened, shown } from './words';

type Planned = readonly [label: unknown, step: unknown];

// As written, and then whatever ran that the scenario no longer names.
const plannedSteps = ({ def, result }: CaseRead): readonly Planned[] => {
  const written = (key: string, prefix: string): readonly Planned[] =>
    listOf(field(def, key) ?? []).map((step, i) => [`${prefix}-${i + 1}`, step]);
  const planned = [...written('steps', 'step'), ...written('cleanup', 'cleanup')];
  const labels = new Set(planned.map(([label]) => label));
  const rest = result.steps
    .filter((step) => !labels.has(step['label']))
    .map((step): Planned => [step['label'], { kind: step['kind'], says: step['says'] }]);
  return [...planned, ...rest];
};

type Ran = CaseRead['result']['steps'][number];

type Found = { readonly result: Ran; readonly step: unknown; readonly detail: unknown };

const outcome = ({ result, step, detail }: Found, hide: Hide): Pick<Step, 'happened' | 'saw'> => {
  if (!detail) {
    return {
      happened:
        'What this step saw is no longer on disk as the run recorded it, so it is not shown.',
    };
  }
  const seen = field(detail, 'seen');
  const why = field(detail, 'detail');
  return {
    happened: result.ok
      ? happened(step, seen, hide)
      : `It failed: ${why ? hide.text(why) : result['why']}`,
    saw: seen === null ? null : shown(seen, hide),
  };
};

export const stepsOf = (read: CaseRead, hide: Hide): readonly Step[] => {
  const ran = new Map(read.result.steps.map((step) => [step['label'], step]));
  return plannedSteps(read).map(([label, step]): Step => {
    const result = ran.get(label);
    const base = {
      label,
      says: hide.whole(needed(step, 'says') ?? result?.['says'] ?? label),
      cleanup: textValue(label).startsWith('cleanup-'),
      expected: expected(step, hide),
      asked: read.def ? shown(step, hide) : null,
    };
    if (!result) {
      return { ...base, state: 'not run', happened: 'Not run, because an earlier step failed.' };
    }
    const found = { result, step, detail: read.details.get(label) };
    return { ...base, state: result.ok ? 'ok' : 'failed', ...outcome(found, hide) };
  });
};
