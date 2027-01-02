// One changed file as parts: those to try, and those that are left out and why.
import type { Hunk } from '../affected';
import { judgeWith, type Convert, type Effect } from './effect';
import { namedFunctions } from './functions';
import { partsOf, type Part } from './parts';
import { hasJsxIn, scan } from './scan';

export type LeftOutPart = Part & { readonly why: 'imports' | 'unused' };

export type SourceFile = {
  readonly path: string;
  // The old path of a renamed file.
  readonly from: string | null;
  readonly kind: 'new' | 'changed' | 'moved';
  // Empty for a new file.
  readonly base: string;
  readonly current: string;
  readonly parts: readonly Part[];
  readonly leftOut: readonly LeftOutPart[];
};

export type Changed = Omit<SourceFile, 'parts' | 'leftOut'> & { readonly hunks: readonly Hunk[] };

export type SplitFile = {
  readonly file: SourceFile;
  // A part is listed that may only change types.
  readonly hasUncheckedTypes: boolean;
};

// `.d.ts`, `.d.mts` and `.d.css.ts` give no JavaScript at all.
const DECLARATIONS = /\.d(?:\.[\w-]+)?\.[cm]?ts$/;

const partsIn = ({ path, base, current, hunks }: Changed): readonly Part[] => {
  if (DECLARATIONS.test(path)) return [];
  const tokens = scan(current, hasJsxIn(path));
  const functions = tokens ? namedFunctions(current, tokens) : [];
  return partsOf({ base, current, hunks, functions });
};

export const splitFile = (changed: Changed, convert: Convert): SplitFile => {
  const { path, from, kind, base, current } = changed;
  const source = { path, from, kind, base, current };
  const judge = judgeWith(source, convert);
  const judged = partsIn(changed).map((part): readonly [Part, Effect] => [part, judge(part)]);
  const parts = judged.flatMap(([part, effect]) =>
    effect === 'tried' || effect === 'tried-untyped' ? [part] : [],
  );
  const leftOut = judged.flatMap(([part, why]): readonly LeftOutPart[] =>
    why === 'imports' || why === 'unused' ? [{ ...part, why }] : [],
  );
  const hasUncheckedTypes = judged.some(([, effect]) => effect === 'tried-untyped');
  return { file: { ...source, parts, leftOut }, hasUncheckedTypes };
};
