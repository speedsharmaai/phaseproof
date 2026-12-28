// The outside code reviewers an approval signed.
import { field, isRecord } from '../kernel';
import type { StoredReviewer } from '../reviews';
import { refuse } from './refusal';

// An entry that cannot be read may be a reviewer the owner asked for, so it is not passed over.
export const signedOutside = (approval: unknown): readonly Readonly<Record<string, unknown>>[] => {
  const outside = field(approval, 'outside') ?? [];
  if (Array.isArray(outside) && outside.every(isRecord)) return outside;
  return refuse(
    'the approval of this phase is damaged: its list of outside reviewers cannot be read. ' +
      'The owner approves the phase again',
  );
};

export const signedCodeReviewers = (approval: unknown): readonly StoredReviewer[] =>
  signedOutside(approval)
    .filter((entry) => entry['role'] === 'code-reviewer')
    .map(({ provider, model, required, settings }) => ({ provider, model, required, settings }));
