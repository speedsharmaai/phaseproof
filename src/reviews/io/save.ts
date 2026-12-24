// Records a reply and saves it, so that a round is counted even where a file cannot be written.
import { writeFileSync } from 'node:fs';
import { recordReview } from '../../gate/io';
import { sha256 } from '../../kernel';
import { reviewFile, where } from '../../phase';
import { appendLedger, bumpCount, ledgerFile, reasonOf } from '../../phase/io';
import { outsideFile } from '../outside';
import { verdictOf, type Outcome } from '../verdict';
import type { Prepared, Reviewer, ReviewRun } from './ask';
import { recordHistory } from './history';

export type Received = {
  readonly reviewer: Reviewer;
  readonly prepared: Prepared;
  // The reply under a header that says who gave it.
  readonly file: string;
};

export const headed = ({ provider, model }: Reviewer, reply: string): string =>
  `<!-- outside review: provider=${provider} model=${model} at=${new Date().toISOString()} -->\n${reply}`;

const because = (error: unknown): string => reasonOf(error).replace(/^is /, '');

// Each answers why it failed, or null. The caller tells every failure at the end.
const appendRecord = (review: ReviewRun, received: Received, verdict: string): string | null => {
  const { root, phase, kind } = review;
  const { reviewer, prepared, file } = received;
  const { key, round, fingerprint, settings, provider } = prepared;
  try {
    appendLedger(root, {
      type: 'review',
      phase,
      kind,
      provider: key.provider,
      ...(reviewer.first ? { slot: 'first' } : {}),
      model: reviewer.model,
      round,
      verdict,
      review: sha256(file),
      fingerprint,
      settings,
      address: where(provider),
      at: new Date().toISOString(),
    });
    return null;
  } catch (error) {
    return `${reviewer.provider}: its reply arrived (${verdict}) but the record ${ledgerFile(root)} could not be written (${because(error)}). The request is counted in the git directory. Fix that path, then the owner runs /phaseproof:allow ${reviewer.provider}`;
  }
};

const saveFile = (review: ReviewRun, received: Received, verdict: string): string | null => {
  const { root, phase, kind } = review;
  const { reviewer, prepared, file } = received;
  const target = reviewer.first
    ? reviewFile(root, phase, kind)
    : outsideFile(root, { phase, kind }, reviewer.provider);
  try {
    writeFileSync(target, file);
    if (!reviewer.first) return null;
    recordHistory(root, target);
    if (kind === 'code' && prepared.seen) recordReview(root, target, prepared.seen);
    return null;
  } catch (error) {
    return `${reviewer.provider}: round ${prepared.round} is recorded (${verdict}) and this input cannot be asked again as it is, but the review could not be saved to ${target} (${because(error)}). Fix that path, then the owner runs /phaseproof:allow ${reviewer.provider} to ask again. The reply's verdict and blockers are printed above`;
  }
};

export type Kept = {
  readonly outcome: Outcome;
  readonly isCounted: boolean;
  readonly failure: string | null;
};

export const save = (review: ReviewRun, received: Received): Kept => {
  const { prepared, file } = received;
  const { key, fingerprint, settings } = prepared;
  const outcome = verdictOf(file);
  const unrecorded = appendRecord(review, received, outcome.verdict);
  const isCounted = bumpCount(review.root, key, { fingerprint, settings });
  const failure = unrecorded ?? saveFile(review, received, outcome.verdict);
  return { outcome, isCounted, failure };
};
