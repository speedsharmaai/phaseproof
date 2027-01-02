// What one run with a part undone says about that part.
import type { Gone, Missing } from './missing';
import { failureOf, hasPassed, type Failure, type Run } from './output';
import type { Part } from './parts';
import type { SourceFile } from './split';

export type Why =
  { readonly kind: 'syntax' } | { readonly kind: 'did-not-finish' } | Failure | Gone;

export type Answer =
  | { readonly result: 'noticed' }
  | { readonly result: 'unnoticed' }
  | { readonly result: 'inconclusive'; readonly why: Why };

export type Change = {
  readonly names: ReadonlySet<string>;
  readonly missing: Missing;
};

type Tried = {
  readonly file: SourceFile;
  readonly part: Part;
  // What the runs of the same command with nothing undone printed.
  readonly noise: ReadonlySet<string>;
};

const inconclusive = (why: Why): Answer => ({ result: 'inconclusive', why });

export const judgeRun = (run: Run, change: Change, { file, part, noise }: Tried): Answer => {
  if (run.isLate) return inconclusive({ kind: 'did-not-finish' });
  if (hasPassed(run, noise)) return { result: 'unnoticed' };
  const why = failureOf(run.output, noise, change.names) ?? change.missing(file, part);
  return why ? inconclusive(why) : { result: 'noticed' };
};
