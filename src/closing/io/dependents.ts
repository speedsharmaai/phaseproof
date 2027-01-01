import { findPhaseBase, listSince, phaseDependents } from '../../affected/io';
import { hasScopeLines } from '../../affected';
import { parseApproval } from '../../phase';
import type { FirstReview } from '../../reviews';
import { dependentRulings } from '../../reviews';
import { judgeDependents, type JudgedDependents } from '../dependent-words';
import type { Gated } from './warnings';

const NOTHING: JudgedDependents = { broken: [], warnings: [] };

type Reviewed = { readonly code: string; readonly first: FirstReview | null };

// Worked out again from the approval's base: no record of what `affected` printed is kept.
export const dependentsJudged = (
  { root, approval }: Gated,
  { code, first }: Reviewed,
): JudgedDependents => {
  const signed = parseApproval(approval);
  if (!signed || !hasScopeLines(signed)) return NOTHING;
  const phased = phaseDependents(signed, listSince(root, findPhaseBase(root, signed)));
  // A review the script fetched was never sent the list, so nothing in it is a ruling.
  const isFetched = first?.ok === true && first.via === 'fetched';
  return judgeDependents({
    dependents: phased.dependents,
    why: phased.state === 'named' ? phased.why.reason : null,
    rulings: dependentRulings(isFetched ? null : code),
  });
};
