import { readJson } from '../../kernel/io';
import { hostsOther } from '../../phase/io';
import { driftSince } from '../fingerprint';
import { cannotRead, hiddenEntries, noBase, notCompared, readReviewRecord } from '../review-drift';
import { withHidden, type ReviewDrift } from '../review-drift';
import { readFingerprint } from './fingerprint';
import { LITERAL, spawnGit } from './git';
import { baseOf, reviewRecordFile } from './review-records';

const isInGit = (root: string): boolean =>
  spawnGit(root, [...LITERAL, 'rev-parse', '--is-inside-work-tree']).stdout?.trim() === 'true';

// Files git was told to treat as unchanged, which no comparison sees.
export const hiddenFromDiff = (root: string): string[] => {
  const result = spawnGit(root, [...LITERAL, 'ls-files', '-v', '-z', '--', '.']);
  return result.status === 0 ? hiddenEntries(result.stdout) : [];
};

export type Review = { readonly approval: unknown; readonly reviewText: string };

export const reviewDrift = (
  root: string,
  phase: string,
  { approval, reviewText }: Review,
): ReviewDrift => {
  if (!baseOf(approval)) return noBase(isInGit(root));
  const tool = hostsOther(root) ? 'the file tool of the session' : 'the Write or Edit tool';
  const record = readJson(reviewRecordFile(root, phase), null);
  const recorded = readReviewRecord({ record, reviewText, tool });
  if (!recorded.isUsable) return notCompared(recorded.why);
  const now = readFingerprint(root, recorded.base);
  if (now.fingerprint === null) return cannotRead(now.reason);
  return withHidden(driftSince(recorded.fingerprint, now.fingerprint), hiddenFromDiff(root));
};
