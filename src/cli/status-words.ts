// The lines of `status`, from what was read.
import { listed } from '../closing';
import { overBudget } from '../gate';
import type { Budget } from '../phase';
import type { Verdict } from '../reviews';

export const phaseLine = (phase: string, folder: string | null, size: unknown): string => {
  const named = folder ? ` (${folder.split(/[\\/]/).pop()})` : ' (no phase folder yet)';
  return `phase ${phase}${named}${size === 'quick' ? ', approved as quick' : ''}`;
};

export const docsLine = (docs: Verdict, size: unknown): string => {
  const skipped = `skipped, the owner approved it as quick (${docs.reason})`;
  return `  docs review  ${docs.pass ? 'pass' : size === 'quick' ? skipped : docs.reason}`;
};

export const staleScope = (changedSim: readonly string[]): string =>
  changedSim.length
    ? `stale, ${listed(changedSim, 3)} changed since approval`
    : 'stale, scope changed since approval';

type Used = { readonly lines: number; readonly files: number };

const part = (used: number, limit: number | null, unit: string): string =>
  limit === null ? `${used} ${unit}` : `${used}/${limit} ${unit}`;

export const budgetLine = (budget: Budget, used: Used): string => {
  const over = overBudget(budget, used) ? ', OVER' : '';
  const lines = part(used.lines, budget.lines, 'lines');
  return `  budget       ${lines}, ${part(used.files, budget.files, 'files')}${over}`;
};

export const hostsLine = (installed: readonly string[], problems: readonly string[]): string => {
  const [problem] = problems;
  const standing = problem === undefined ? ', hook in place' : `, NOT IN PLACE: ${problem}`;
  return `  hosts        ${installed.join(', ')}${standing}`;
};
