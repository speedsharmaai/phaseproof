// The request journal a mock answers with.
import { isRecord, parseJson } from '../../kernel';

export type JournalCall = {
  readonly method: unknown;
  readonly url: unknown;
  readonly status: unknown;
};

const fieldOf = (value: unknown, name: string): unknown =>
  isRecord(value) ? value[name] : undefined;

// What a journal holds under "requests", as the mock wrote each one. Text that is not JSON, or
// whose list is not a list, is an error: an empty answer would read as "no calls were made".
export const journalRequests = (text: string): readonly unknown[] => {
  const journal = parseJson(text);
  if (journal === null) throw new TypeError('the journal is not an object');
  const requests = fieldOf(journal, 'requests') ?? [];
  if (!Array.isArray(requests)) throw new TypeError('the journal lists no requests');
  return requests;
};

const seenOf = (entry: unknown): JournalCall => {
  if (entry === null) throw new TypeError('the journal holds an empty request');
  const request = fieldOf(entry, 'request');
  const status =
    fieldOf(fieldOf(entry, 'response'), 'status') ??
    fieldOf(fieldOf(entry, 'responseDefinition'), 'status') ??
    null;
  return {
    method: fieldOf(request, 'method') ?? '?',
    url: fieldOf(request, 'url') ?? '?',
    status,
  };
};

export const parseJournal = (text: string): readonly JournalCall[] =>
  journalRequests(text).map(seenOf);
