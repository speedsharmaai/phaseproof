// The request journal a mock answers with.
import { parseJson } from '../../kernel';
import { propertyOf } from './property';

export type JournalCall = {
  readonly method: unknown;
  readonly url: unknown;
  readonly status: unknown;
};

// What a journal holds under "requests". It need not be a list.
export const journalList = (text: string): unknown => {
  const journal = parseJson(text);
  if (journal === null) throw new TypeError('the journal is not an object');
  return propertyOf(journal, 'requests') ?? [];
};

// The requests as the mock wrote each one. Text that is not JSON, or whose list is not a list, is
// an error: an empty answer would read as "no calls were made".
export const journalRequests = (text: string): readonly unknown[] => {
  const requests = journalList(text);
  if (!Array.isArray(requests)) throw new TypeError('the journal lists no requests');
  return requests;
};

const seenOf = (entry: unknown): JournalCall => {
  if (entry === null) throw new TypeError('the journal holds an empty request');
  const request = propertyOf(entry, 'request');
  const status =
    propertyOf(propertyOf(entry, 'response'), 'status') ??
    propertyOf(propertyOf(entry, 'responseDefinition'), 'status') ??
    null;
  return {
    method: propertyOf(request, 'method') ?? '?',
    url: propertyOf(request, 'url') ?? '?',
    status,
  };
};

export const parseJournal = (text: string): readonly JournalCall[] =>
  journalRequests(text).map(seenOf);
