import { findPhaseBase, listSince, phaseDependents } from '../../affected/io';
import { hasScopeLines, whatFailed } from '../../affected';
import { parseApproval } from '../../phase';
import type { FirstReview } from '../../reviews';
import { dependentRulings } from '../../reviews';
import { judgeDependents, type JudgedDependents } from '../dependent-words';
import { refuse } from '../refusal';
import type { Gated } from './warnings';

const NOTHING: JudgedDependents = { broken: [], warnings: [] };

// A gate that goes on would drop every ruling on a file the scope does not name.
const unread = (error: unknown): string => {
  const { why, fix } = whatFailed(error);
  return `the files that depend on this change could not be worked out, because ${why}. ${fix}, then run the gate again`;
};

type Reviewed = { readonly code: string; readonly first: FirstReview | null };

// Worked out again from the approval's base: no record of what `affected` printed is kept.
export const dependentsJudged = (
  { root, approval }: Gated,
  { code, first }: Reviewed,
): JudgedDependents => {
  const signed = parseApproval(approval);
  if (!signed || !hasScopeLines(signed)) return NOTHING;
  const phased = phaseDependents(
    { root, approval: signed },
    listSince(root, findPhaseBase(root, signed)),
  );
  if (phased.state === 'failed') refuse(unread(phased.error));
  // A review the script fetched was never sent the list, so nothing in it is a ruling.
  const isFetched = first?.ok === true && first.via === 'fetched';
  return judgeDependents({
    dependents: phased.dependents,
    why: phased.state === 'named' ? phased.why : null,
    rulings: dependentRulings(isFetched ? null : code),
  });
};
