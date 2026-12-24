// The reviews that were saved, one JSON line each.
import { isOneOf, isRecord, parseJson, readOrDefault } from '../kernel';

export const KINDS = ['docs', 'code', 'design'] as const;
export type ReviewKind = (typeof KINDS)[number];

export const REVIEWER_OF: Readonly<Record<ReviewKind, string>> = {
  docs: 'doc-reviewer',
  code: 'code-reviewer',
  design: 'design-reviewer',
};

// An entry keeps whatever else was written with it, such as the model the review ran on.
export type Entry = Readonly<Record<string, unknown>> & {
  readonly phase: string;
  readonly kind: ReviewKind;
  readonly verdict: 'PASS' | 'FAIL';
  readonly review?: unknown;
  readonly blockers: number;
};

const countOf = (blockers: unknown): number =>
  typeof blockers === 'number' && Number.isInteger(blockers) && blockers >= 0 ? blockers : 0;

const entryIn = (line: string): Entry | null => {
  const entry = readOrDefault(() => parseJson(line), null);
  if (!isRecord(entry)) return null;
  const { phase, kind, verdict, blockers } = entry;
  if (typeof phase !== 'string' || !isOneOf(KINDS, kind)) return null;
  if (verdict !== 'PASS' && verdict !== 'FAIL') return null;
  return { ...entry, phase, kind, verdict, blockers: countOf(blockers) };
};

// A damaged line is skipped.
export const entriesIn = (text: string): Entry[] =>
  text.split('\n').flatMap((line) => entryIn(line) ?? []);
