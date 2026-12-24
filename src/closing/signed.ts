// The outside code reviewers an approval signed, as the script wrote them.
import { field, isRecord, listOf, needed } from '../kernel';
import type { Outside } from '../phase';
import { refuse } from './refusal';

const isOptionalText = (value: unknown): boolean =>
  value === undefined || value === null || typeof value === 'string';

const isCodeReviewer = (value: unknown): value is Outside =>
  isRecord(value) &&
  value['role'] === 'code-reviewer' &&
  typeof value['provider'] === 'string' &&
  typeof value['model'] === 'string' &&
  typeof value['required'] === 'boolean' &&
  isOptionalText(value['settings']);

export const signedCodeReviewers = (approval: unknown): readonly Outside[] => {
  const signed = listOf(field(approval, 'outside') ?? []).filter(
    (entry) => needed(entry, 'role') === 'code-reviewer',
  );
  if (!signed.every(isCodeReviewer)) {
    refuse('the outside reviewers in the approval cannot be read. The owner approves again');
  }
  return signed;
};
