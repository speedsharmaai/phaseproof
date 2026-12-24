// The review a script fetched, or a session saved, before any other counts.
import type { LedgerEntry } from '../phase';

export const stale = (kind: string): string =>
  kind === 'docs'
    ? 'the docs changed after the docs review. Run: phaseproof review docs'
    : 'code changed after the code review was saved. Run: phaseproof review code';

type FirstText = { readonly phase: string; readonly kind: string; readonly review: string };

// The last record of this very text as the first review of the phase.
export const fetchedEntry = (
  entries: readonly LedgerEntry[],
  { phase, kind, review }: FirstText,
): LedgerEntry | undefined =>
  entries
    .filter(
      (entry) =>
        entry['type'] === 'review' &&
        entry['slot'] === 'first' &&
        entry['phase'] === phase &&
        entry['kind'] === kind &&
        entry['review'] === review,
    )
    .at(-1);

export type FirstReview =
  | { readonly ok: false; readonly why: string }
  // A code review that the code has moved past still stands, and says so.
  | { readonly ok: true; readonly via: 'fetched' | 'session'; readonly stale?: string | null };

export const notFetched = (kind: string, hasFirst: boolean): string =>
  `it was not fetched by phaseproof: the script has no record of this file${hasFirst ? '' : ', and no session saved it with its own file tool'}. Run: phaseproof review ${kind}`;
