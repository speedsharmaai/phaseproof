// The `**Touches:**` line of the approval, for a write to code that is otherwise open.
import { globMatches, touchesOf, type Touches } from '../../phase';
import { currentPhase, loadApproval } from '../../phase/io';
import { ALLOW, refuse, type Verdict } from '../refusal';
import { isTestOrBesideTests } from '../test-files';

// `path` is the one the write would really reach.
type Reached = { readonly path: string; readonly isHardLinked: boolean };

const isOpen = (touches: Touches, { path, isHardLinked }: Reached): boolean =>
  touches === 'any' ||
  touches.some((pattern) => globMatches(pattern, path)) ||
  (!isHardLinked && isTestOrBesideTests(path));

export const touchesVerdict = (root: string, reached: Reached): Verdict => {
  const phase = currentPhase(root);
  const approval = phase ? loadApproval(root, phase) : null;
  const touches = touchesOf(approval);
  if (!phase || touches === null || isOpen(touches, reached)) return ALLOW;
  const facts = { path: reached.path, phase, isQuick: approval?.['size'] === 'quick' };
  return refuse({ kind: 'outside-touches', facts });
};
