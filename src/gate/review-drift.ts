// What changed since the code review, or why that cannot be said.
import { isRecord, sha256 } from '../kernel';
import { firstFew, isFingerprint, type Drift, type Fingerprint } from './fingerprint';

// Compared, perhaps with a warning; or not compared, since it could not be; or left out, with why.
export type ReviewDrift = Drift &
  (
    | { readonly unknown?: never; readonly skipped?: never; readonly warning?: string }
    | { readonly unknown: string; readonly skipped?: never; readonly warning?: never }
    | { readonly unknown?: never; readonly skipped: true; readonly warning: string }
  );

const NOTHING: Drift = { changed: [], fresh: [] };

export const notCompared = (why: string): ReviewDrift => ({
  ...NOTHING,
  skipped: true,
  warning: `code changes made after the code review were not compared: ${why}`,
});

export const noBase = (isInGit: boolean): ReviewDrift =>
  isInGit ? notCompared('the phase was approved before the repository had a commit') : NOTHING;

export type ReviewRecord =
  | { readonly isUsable: false; readonly why: string }
  | { readonly isUsable: true; readonly base: unknown; readonly fingerprint: Fingerprint };

const unusable = (why: string): ReviewRecord => ({ isUsable: false, why });

type Saved = { readonly record: unknown; readonly reviewText: string; readonly tool: string };

export const readReviewRecord = ({ record, reviewText, tool }: Saved): ReviewRecord => {
  if (!record) {
    return unusable(
      `there is no record of the code it saw. The record is made when the review is saved with ${tool}; a review saved another way, or a git call that timed out, leaves none`,
    );
  }
  const written = isRecord(record) ? record : {};
  if (written['review'] !== sha256(reviewText)) {
    return unusable(
      `the review file is not the one that was recorded. It was changed some other way than ${tool}`,
    );
  }
  const { fingerprint, error, base } = written;
  if (isFingerprint(fingerprint)) return { isUsable: true, base, fingerprint };
  return unusable(typeof error === 'string' ? error : 'the record is damaged');
};

export const cannotRead = (reason: string | undefined): ReviewDrift => ({
  ...NOTHING,
  unknown: reason
    ? `${reason}; run the gate again`
    : 'git could not list or read the code as it is now (an unreadable file, or a file name with a line break, can cause this). Fix that, or gitignore the file',
});

const SHOWN = 5;

export const withHidden = (drift: Drift, hidden: readonly string[]): ReviewDrift =>
  hidden.length
    ? {
        ...drift,
        warning: `files marked assume-unchanged or skip-worktree are not compared with the review: ${firstFew(hidden, SHOWN)}`,
      }
    : drift;

// `ls-files -v -z` marks such a file with a small letter, or S.
export const hiddenEntries = (output: string): string[] =>
  output
    .split('\0')
    .filter((entry) => /^([a-z]|S) /.test(entry))
    .map((entry) => entry.slice(2));
