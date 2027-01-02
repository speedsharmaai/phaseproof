// The entries of the list of what a file exports. Each is a string, so that two lists compare.
import type { Token } from './tokens';

export type Entries = readonly string[];

export const nameEntry = (name: string): string => `name ${name}`;

export const starEntry = (path: string): string => `all of ${path}`;

// `object` for names one by one, `value` for one thing, and `other` for all that is not told apart.
export const formEntry = (form: 'object' | 'value' | 'other'): string => `form ${form}`;

// Where the names cannot be told, every word counts as one. No name starts with a digit.
export const wordEntries = (tokens: readonly Token[]): Entries =>
  tokens.flatMap(({ text }) =>
    (text.match(/(?<![\p{ID_Continue}$])#?[\p{ID_Start}_$][\p{ID_Continue}$]*/gu) ?? []).map(
      nameEntry,
    ),
  );
