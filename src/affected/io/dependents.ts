// The one place that works out what the code reviewer is asked about, for `affected` and the gate.
import { attempt } from '../../kernel';
import { touchesOf, usedByOf, type Approval } from '../../phase';
import { loadConfig } from '../../phase/io';
import { dependentsOf, outsideTouches, type Dependents } from '../dependents';
import type { Base } from './base';
import { readChangedFiles } from './changes';
import type { Affected } from './list';

type Listing = Extract<Affected, { ok: true }>;

type Unlisted = Extract<Affected, { ok: false }>;

export type Phased =
  | {
      readonly state: 'compared';
      readonly root: string;
      readonly since: Extract<Base, { ok: true }>;
      readonly changed: number;
      readonly dependents: Dependents;
    }
  // Nothing was compared, so only the files the scope names are there.
  | {
      readonly state: 'named';
      readonly why: Unlisted;
      readonly dependents: Dependents;
    };

const outsideIn = ({ root, base }: Listing, approval: Approval) => {
  const touches = touchesOf(approval);
  if (touches === null || touches === 'any') return [];
  const files = readChangedFiles(root, base.commit);
  return outsideTouches(files, touches, loadConfig(root).docPaths);
};

export const phaseDependents = (approval: Approval, listing: Affected): Phased => {
  const usedBy = usedByOf(approval) ?? [];
  const namedOnly = (why: Unlisted): Phased => ({
    state: 'named',
    why,
    dependents: dependentsOf({ usedBy, entries: [], outside: [] }),
  });
  if (!listing.ok) return namedOnly(listing);
  const outside = attempt(() => outsideIn(listing, approval));
  if (!outside.ok) return namedOnly({ ok: false, reason: 'git-failed', error: outside.error });
  const { root, base: since, changes, entries } = listing;
  const dependents = dependentsOf({ usedBy, entries, outside: outside.value });
  return {
    state: 'compared',
    root,
    since,
    changed: changes.length,
    dependents,
  };
};
