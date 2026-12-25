// The reviews and the proof a gate rests on, asked before and after the checks.
import { fingerprintOf, reviewDrift } from '../../gate/io';
import type { ReviewDrift } from '../../gate';
import { field } from '../../kernel';
import { readText } from '../../kernel/io';
import { reviewFile } from '../../phase';
import { proofRequired, unsignedStart } from '../../phase/io';
import { judgeProof, type Judgement } from '../../proof/io';
import type { FirstReview, StoredReviewer } from '../../reviews';
import { firstReviewer, judgeOutside, type OutsideJudged } from '../../reviews/io';
import { refuse } from '../refusal';
import { signedCodeReviewers } from '../signed';
import { listed } from '../words';
import { firstSeen, passedReview, rolesInOrder } from './require';
import { approvedBase } from './warnings';

export type Gated = { readonly root: string; readonly phase: string; readonly approval: unknown };

const docsReviewed = ({ root, phase, approval }: Gated): string | null => {
  if (field(approval, 'size') === 'quick') return readText(reviewFile(root, phase, 'docs'));
  const review = { phase, kind: 'docs' };
  const text = passedReview(root, review);
  firstSeen(root, review, { text, approval });
  return text;
};

export type Reviews = {
  readonly docs: string | null;
  readonly code: string;
  readonly first: FirstReview | null;
};

export const reviewsOnFile = (gated: Gated): Reviews => {
  const { root, phase, approval } = gated;
  rolesInOrder(root);
  const unsigned = unsignedStart(root, phase, approval);
  if (unsigned) refuse(`${unsigned}. The owner approves again, then the review is made again`);
  const docs = docsReviewed(gated);
  const review = { phase, kind: 'code' };
  const code = passedReview(root, review);
  const first = firstSeen(root, review, { text: code, approval });
  return { docs, code, first };
};

export const proofNow = ({ root, phase }: Gated): Judgement | null => {
  const proven = proofRequired(root, phase) ? judgeProof(root, phase) : null;
  if (proven && proven.state !== 'passed') refuse(String(proven.why));
  return proven;
};

const compared = ({ root, phase, approval }: Gated, reviewText: string): ReviewDrift => {
  const drift = reviewDrift(root, phase, { approval, reviewText });
  if (drift.unknown) refuse(`code could not be compared with the code review: ${drift.unknown}`);
  return drift;
};

const notCompared = (root: string, phase: string): never => {
  const provider = firstReviewer(root, 'code')?.provider ?? '<provider>';
  return refuse(
    `code review for phase ${phase}: the record of what the fetched review saw is missing or damaged, so the code cannot be compared with it. The owner allows the provider again (phaseproof allow ${provider}), and then the review is run again: phaseproof review code`,
  );
};

const stillStands = (gated: Gated, first: FirstReview | null, drift: ReviewDrift): void => {
  if (!first?.ok) return;
  if (first.stale && !drift.changed.length && !drift.fresh.length) refuse(first.stale);
  if (first.via === 'fetched' && drift.skipped) notCompared(gated.root, gated.phase);
};

export const codeAsReviewed = (gated: Gated, { code, first }: Reviews): ReviewDrift => {
  const drift = compared(gated, code);
  stillStands(gated, first, drift);
  if (drift.changed.length) {
    refuse(
      `code changed after the code review was saved: ${listed(drift.changed)}. Review the current code again. If a check, formatter or build wrote these files, commit or gitignore that output before the review`,
    );
  }
  return drift;
};

const judgedOutside = (gated: Gated, reviewers: readonly StoredReviewer[]): OutsideJudged => {
  const { root, phase, approval } = gated;
  const base = approvedBase(approval);
  const fingerprint = fingerprintOf(root, phase, { kind: 'code', base });
  return judgeOutside(root, { phase, kind: 'code', fingerprint }, reviewers);
};

export type Agreed = {
  readonly signed: readonly StoredReviewer[];
  readonly warnings: readonly string[];
};

export const outsideAgreed = (gated: Gated): Agreed => {
  const signed = signedCodeReviewers(gated.approval);
  if (!signed.length) return { signed, warnings: [] };
  const { failures, warnings } = judgedOutside(gated, signed);
  if (failures.length) refuse(failures.join('\n'));
  return { signed, warnings };
};

const WROTE =
  'A check changed the code while the gate ran: git has to ignore what it writes (and stop tracking it if it is tracked), or the check has to stop writing it';

type After = { readonly code: string; readonly signed: readonly StoredReviewer[] };

// A check can rewrite code, so a phase that needs proof is judged again on what the checks left.
export const judgedAgain = (gated: Gated, { code, signed }: After): void => {
  const after = judgeProof(gated.root, gated.phase);
  if (after.state !== 'passed') refuse(`${String(after.why)}. ${WROTE}`);
  const later = compared(gated, code);
  if (later.changed.length) {
    refuse(
      `code changed after the code review was saved: ${listed(later.changed)}. ${WROTE}, then review again`,
    );
  }
  if (!signed.length) return;
  const { failures } = judgedOutside(gated, signed);
  if (failures.length) refuse(`${failures.join('\n')}\n${WROTE}, then review again`);
};
