// The one place that works out what the code reviewer is asked about, for `affected` and the gate.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { attempt } from '../../kernel';
import { touchesOf, usedByOf, type Approval, type Reader } from '../../phase';
import { loadConfig } from '../../phase/io';
import { dependentsOf, outsideTouches, type Dependents } from '../dependents';
import type { Uncompared } from '../why';
import type { Found, GitFailed } from './base';
import { readChangedFiles } from './changes';
import type { Affected } from './list';

type Listing = Extract<Affected, { ok: true }>;

export type Phased =
  | {
      readonly state: 'compared';
      readonly since: Found;
      readonly changed: number;
      readonly isBelowTop: boolean;
      readonly common: readonly string[];
      readonly dependents: Dependents;
    }
  // Nothing was compared, so only the files the scope names are there.
  | {
      readonly state: 'named';
      readonly why: Uncompared;
      readonly dependents: Dependents;
    }
  | { readonly state: 'failed'; readonly error: unknown };

const outsideIn = ({ root, base }: Listing, approval: Approval) => {
  const touches = touchesOf(approval);
  if (touches === null || touches === 'any') return [];
  const files = readChangedFiles(root, base.commit);
  return outsideTouches(files, touches, loadConfig(root).docPaths);
};

type Compared = Listing | Uncompared | GitFailed;

const goneOf = (root: string, usedBy: readonly Reader[]): ReadonlySet<string> =>
  new Set(usedBy.map(({ path }) => path).filter((path) => !existsSync(join(root, path))));

type Project = { readonly root: string; readonly approval: Approval };

export const phaseDependents = ({ root, approval }: Project, listing: Compared): Phased => {
  const usedBy = usedByOf(approval) ?? [];
  const gone = goneOf(root, usedBy);
  if (!listing.ok) {
    if (listing.reason === 'git-failed') return { state: 'failed', error: listing.error };
    const dependents = dependentsOf({ usedBy, entries: [], outside: [], gone });
    return { state: 'named', why: listing, dependents };
  }
  const outside = attempt(() => outsideIn(listing, approval));
  if (!outside.ok) return { state: 'failed', error: outside.error };
  const { base: since, changes, entries, common, isBelowTop } = listing;
  const dependents = dependentsOf({ usedBy, entries, outside: outside.value, gone });
  const changed = changes.length;
  return { state: 'compared', since, changed, isBelowTop, common, dependents };
};
