// The screenshots a run took in one scenario, by step and name. The first before run wrote the
// references; the second before run and the after run were compared with them.
import type { Run, Screenshot } from './captures';

export type ScreenStatus = 'noisy' | 'new' | 'changed' | 'same' | 'gone';

export type Screen = {
  readonly step: unknown;
  readonly name: unknown;
  readonly status: ScreenStatus;
  readonly diff?: string;
};

export type Three = readonly [Run, Run, Run];

const screensOf = (run: Run, scenario: string): ReadonlyMap<string, Screenshot> => {
  const evidence: readonly Screenshot[] = run.record.evidence ?? [];
  return new Map(
    evidence
      .filter((entry) => entry.scenario === scenario && entry.kind === 'screenshot')
      .map((entry) => [`${String(entry.step)}/${String(entry.name)}`, entry]),
  );
};

type Sides = { readonly isKnown: boolean; readonly again: unknown; readonly verdict: unknown };

// A screenshot the first before run took must have been compared, and found the same, by the
// second; anything else (changed, missing, written, new) means the before side cannot be trusted.
const statusOf = ({ isKnown, again, verdict }: Sides): ScreenStatus => {
  if (isKnown && again !== 'same') return 'noisy';
  if (!isKnown || verdict === 'new' || verdict === 'written') return 'new';
  return verdict === 'changed' ? 'changed' : 'same';
};

export const compareScreens = (scenario: string, [b1, b2, a]: Three): readonly Screen[] => {
  const [first, again, after] = [
    screensOf(b1, scenario),
    screensOf(b2, scenario),
    screensOf(a, scenario),
  ];
  const seen = [...after].map(([key, shot]): Screen => {
    const diff = shot.diff
      ? `.phaseproof/cache/sim/${a.record.run}/evidence/${String(shot.diff)}`
      : null;
    const sides = { isKnown: first.has(key), again: again.get(key)?.verdict };
    const status = statusOf({ ...sides, verdict: shot.verdict });
    const image = diff && status === 'changed' ? { diff } : {};
    return { step: shot.step, name: shot.name, status, ...image };
  });
  const gone = [...first]
    .filter(([key]) => !after.has(key))
    .map(([, shot]): Screen => ({ step: shot.step, name: shot.name, status: 'gone' }));
  return [...seen, ...gone];
};
