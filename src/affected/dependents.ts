// In a phase with **Touches:** or **Used by:**, the files the code reviewer rules on.
import { sha256 } from '../kernel';
import { isTestOrBesideTests } from '../gate';
import { globMatches, inStateDir, isDoc, touchesOf, usedByOf } from '../phase';
import type { Approval, Reader, Touches } from '../phase';
import type { Kind } from './names';
import type { Entry } from './rank';

const FOUND_BY_NAME = 10;

// `line` is the first that uses one of the names, null for a named file that uses none.
export type Listed = {
  readonly id: string;
  readonly path: string;
  readonly line: number | null;
  readonly names: readonly string[];
  // Named in **Used by:** and moved or deleted since.
  readonly isGone: boolean;
};

type Changed = { readonly path: string; readonly kind: Kind };

export type Outsider = Changed & { readonly id: string };

export type Dependents = {
  // Named in **Used by:**, without those that are in `outside`.
  readonly named: readonly Listed[];
  readonly found: readonly Listed[];
  // Found by name as well, and nobody is asked about them.
  readonly more: readonly Entry[];
  readonly outside: readonly Outsider[];
};

export const idOf = (path: string): string => sha256(path).slice(0, 10);

export const hasScopeLines = (approval: Approval | null): boolean =>
  touchesOf(approval) !== null || usedByOf(approval) !== null;

// Docs and tests are open to edits anyway, and phaseproof's own files are not the phase's.
export const outsideTouches = (
  files: readonly Changed[],
  touches: Touches | null,
  docPaths: readonly string[],
): readonly Changed[] => {
  if (touches === null || touches === 'any') return [];
  return files.filter(
    ({ path }) =>
      !touches.some((pattern) => globMatches(pattern, path)) &&
      !isDoc(path, docPaths) &&
      !isTestOrBesideTests(path) &&
      !path.split('/').some(inStateDir),
  );
};

export type Sources = {
  readonly usedBy: readonly Reader[];
  // Everything found by name, in order.
  readonly entries: readonly Entry[];
  readonly outside: readonly Changed[];
  // Files of `usedBy` that are not there to open.
  readonly gone?: ReadonlySet<string>;
};

export const dependentsOf = (sources: Sources): Dependents => {
  const { usedBy, entries, outside, gone = new Set<string>() } = sources;
  const named = new Set(usedBy.map(({ path }) => path));
  const changed = new Set(outside.map(({ path }) => path));
  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  const asListed = (path: string): Listed => {
    const { line = null, names = [] } = byPath.get(path) ?? {};
    return { id: idOf(path), path, line, names, isGone: gone.has(path) };
  };
  const others = entries.filter(({ path }) => !named.has(path));
  return {
    named: [...named].filter((path) => !changed.has(path)).map(asListed),
    found: others.slice(0, FOUND_BY_NAME).map(({ path }) => asListed(path)),
    more: others.slice(FOUND_BY_NAME),
    outside: outside.map(({ path, kind }) => ({ id: idOf(path), path, kind })),
  };
};
