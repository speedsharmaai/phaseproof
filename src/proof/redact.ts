// The redaction of a report: how values are hidden, and what the reader is told could not be.
import { MAX_SECRETS, MIN_LENGTH, type Redactor } from '../kernel';
import { MAX_PER_LINE } from '../sim';
import type { Hide } from './hide';
import { textValue } from './stored';

export const hideWith = ({ text, whole, deep }: Redactor): Hide => ({
  text: (value) => text(textValue(value)),
  whole: (value) => whole(textValue(value)),
  deep,
});

export type Search = {
  readonly unread: readonly string[];
  readonly skipped: readonly string[];
  readonly unsearched: number;
  readonly unclear: readonly { readonly file: string; readonly names: readonly string[] }[];
  readonly crowded: readonly string[];
  readonly dropped: number;
  readonly short: number;
};

type Limits = { readonly maxEnvFiles: number; readonly hide: (text: string) => string };

const plural = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;

const some = (names: readonly string[], shown: number): string =>
  `${names.slice(0, shown).join(', ')}${names.length > shown ? ` and ${names.length - shown} more` : ''}`;

const SHARE = 'so values from there may show on this page. Read it through before you share it.';

const fileNotes = (found: Search, { maxEnvFiles, hide }: Limits): readonly string[] => {
  const named = (files: readonly string[]): string => hide(some(files, 10));
  const { unread, skipped, crowded, unsearched } = found;
  const unclear = found.unclear.map(({ file, names }) =>
    // The whole sentence goes through the redactor: a name can hold what a value does.
    hide(
      `${file}: the value of ${some(names, 30)} is written in a way this report does not fully read, so it may show on this page. If it is a secret, add its value to "redact" in sim.json.`,
    ),
  );
  return [
    ...(unread.length
      ? [`${plural(unread.length, 'env file')} could not be read (${named(unread)}), ${SHARE}`]
      : []),
    ...unclear,
    ...(skipped.length
      ? [
          `${plural(skipped.length, 'env file')} skipped, over the limit of ${maxEnvFiles} (${named(skipped)}), ${SHARE}`,
        ]
      : []),
    ...(crowded.length
      ? [
          `${plural(crowded.length, 'env file')} ${crowded.length === 1 ? 'has' : 'have'} a line with more than ${MAX_PER_LINE} assignments (${named(crowded)}), ${SHARE}`,
        ]
      : []),
    ...(unsearched
      ? [`${plural(unsearched, 'folder')} not searched for env files, over the limit, ${SHARE}`]
      : []),
  ];
};

const shortNote = (short: number): string => {
  const [entries, are] = short === 1 ? ['entry', 'is'] : ['entries', 'are'];
  return `${short} ${entries} under "redact" in sim.json ${are} shorter than ${MIN_LENGTH} characters and ${are} not used.`;
};

// What the redaction could not use, so the reader knows to look for it.
export const redactionNotes = (found: Search, limits: Limits): readonly string[] => [
  ...fileNotes(found, limits),
  ...(found.dropped
    ? [
        `${plural(found.dropped, 'secret value')} skipped, over the limit of ${MAX_SECRETS}, and may show on this page. The "redact" list of sim.json is never skipped.`,
      ]
    : []),
  ...(found.short ? [shortNote(found.short)] : []),
];
