// The outside code reviewers an approval signed. What is stored is handed on as it is, so that a
// damaged entry is judged the way it always was.
import { field, isRecord, listOf, needed } from '../kernel';
import type { StoredReviewer } from '../reviews';

export const signedCodeReviewers = (approval: unknown): readonly StoredReviewer[] =>
  listOf(field(approval, 'outside') ?? [])
    .filter((entry) => needed(entry, 'role') === 'code-reviewer')
    .filter(isRecord)
    .map(({ provider, model, required, settings }) => ({ provider, model, required, settings }));
