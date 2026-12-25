import { refuse } from '../../../closing';
import { field, listOf, needed } from '../../../kernel';
import { readJson, readText, writeJson } from '../../../kernel/io';
import { approvalFile, blockFile, padPhase, reviewFile, type Outside } from '../../../phase';
import { parseVerdict, type Verdict } from '../../../reviews';
import { thirdRoundFailure } from '../../../reviews/io';
import { printed, type Outcome } from '../../outcome';
import { requireActive } from '../context';

const isCodeReviewer = (entry: unknown): entry is Outside =>
  needed(entry, 'role') === 'code-reviewer';

const signedReviewers = (root: string, phase: string): Outside[] => {
  const approval = readJson(approvalFile(root, phase), {});
  return listOf(field(approval, 'outside') ?? []).filter(isCodeReviewer);
};

const reasonFor = (root: string, phase: string, verdict: Verdict): string => {
  const third = thirdRoundFailure(root, phase, signedReviewers(root, phase));
  if (!verdict.pass && verdict.reason !== 'no review report') return verdict.reason;
  return third ?? refuse(`block is for a failed code review, and phase ${phase} has none`);
};

export const block = (root: string, args: readonly string[]): Outcome => {
  const { phase: current } = requireActive(root);
  const phase = padPhase(args[0] ?? current);
  const verdict = parseVerdict(readText(reviewFile(root, phase, 'code')));
  const reason = reasonFor(root, phase, verdict);
  const blockers = verdict.blockers.slice(0, 20);
  const record = { phase, blockedAt: new Date().toISOString(), reason, blockers };
  writeJson(blockFile(root, phase), record);
  return printed(
    `phase ${phase} blocked: ${reason}. Code is closed until the owner runs /phaseproof:approve ${phase}.`,
  );
};
