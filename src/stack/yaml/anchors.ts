import { bad, sizeOf, type Node } from './node';

const MAX_ALIAS_NODES = 10_000;
const NAME = /^[\w.-]{1,100}$/;

// One for a whole file: the budget for aliases is spent across its documents, and what a document
// spent before it turned out unreadable stays spent.
export type AliasBudget = { readonly charges: { readonly total: number }[] };

// What one document has named so far.
export type Anchors = { readonly named: Map<string, Node>; readonly budget: AliasBudget };

export type AliasUse = { readonly name: string; readonly line: number; readonly isQuiet: boolean };

export const newBudget = (): AliasBudget => ({ charges: [] });

export const newAnchors = (budget: AliasBudget): Anchors => ({ named: new Map(), budget });

export const checkAnchorName = (name: string, line: number): void => {
  if (!NAME.test(name)) bad(line, 'an anchor name this reader does not understand');
};

const charge = ({ charges }: AliasBudget, size: number): number => {
  const total = (charges.at(-1)?.total ?? 0) + size;
  charges.push({ total });
  return total;
};

// An alias to skipped block text is as unread as the block text itself, so outside a quiet place
// it gives the same note.
export const useAlias = (anchors: Anchors, { name, line, isQuiet }: AliasUse): Node => {
  if (!NAME.test(name)) bad(line, 'an alias name this reader does not understand');
  const target = anchors.named.get(name);
  if (!target) return bad(line, 'an alias to an anchor that is not defined above it');
  if ('unread' in target && !isQuiet) bad(line, 'block text, which this reader does not read');
  if (charge(anchors.budget, sizeOf(target)) > MAX_ALIAS_NODES) bad(line, 'too many aliases');
  return target;
};
