// How big a phase has grown, against the budget its scope gives.
import { isDoc } from '../phase';
import type { Budget } from '../phase';

export type Size = { readonly lines: number; readonly files: number };

export const countsForBudget = (relativePath: string, docPaths: readonly string[]): boolean =>
  relativePath !== '.phaseproof' &&
  !relativePath.startsWith('.phaseproof/') &&
  !isDoc(relativePath, docPaths);

export const linesIn = (text: string): number => {
  if (!text || text.includes('\0')) return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
};

export const overBudget = (budget: Budget | null, used: Size | null): string | null => {
  if (!budget || !used) return null;
  const over = (['lines', 'files'] as const).flatMap((unit) => {
    const limit = budget[unit];
    return limit !== null && used[unit] > limit ? [`${used[unit]} ${unit} (budget ${limit})`] : [];
  });
  return over.length ? over.join(' and ') : null;
};
