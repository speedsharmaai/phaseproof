// What `affected` says, for people who have never heard of phaseproof.
import { whatFailed, type Entry, type NoGit } from '../affected';
import { printable } from '../kernel';

export const AFFECTED_USAGE = 'usage: phaseproof affected [base] [--all]';

const SHOWN = 10;

export type Asked = { readonly base: string | null; readonly all: boolean };

// Null for what is refused. Nothing that starts with "-" is ever handed to git.
export const affectedArgs = (args: readonly string[]): Asked | null => {
  const bases = args.filter((arg) => arg !== '--all');
  if (bases.length > 1 || bases.some((arg) => arg.startsWith('-'))) return null;
  return { base: bases[0] ?? null, all: args.includes('--all') };
};

export type Since = {
  readonly from: 'given' | 'approval' | 'branch' | 'head';
  readonly commit: string;
};

export const sinceWords = ({ from, commit }: Since, given: string | null): string =>
  ({
    given: printable(given ?? ''),
    approval: 'the commit this phase started on',
    branch: `commit ${commit.slice(0, 12)}, the last one shared with the default branch`,
    head: 'the last commit',
  })[from];

export type Failure =
  | { readonly reason: 'no-git'; readonly cause: NoGit }
  | { readonly reason: 'no-commit' | 'no-base' | 'approval-base' }
  | { readonly reason: 'git-failed'; readonly error: unknown };

const NO_GIT: Readonly<Record<NoGit, string>> = {
  'no-repository':
    'this folder is not a git repository, so there is nothing to compare your changes with. Run this inside a git repository, or make one with "git init" and commit once.',
  'no-work-tree':
    'there are no checked-out files here (this is a bare repository, or the inside of .git), so there is nothing to compare. Run this in a folder where the files are checked out.',
  'no-program':
    'git is not installed, or is not on PATH, so nothing can be compared. Install git and run this again.',
};

export const affectedRefusal = (failure: Failure, given: string | null): string => {
  if (failure.reason === 'git-failed') {
    const { why, fix } = whatFailed(failure.error);
    return `nothing was listed, because ${why}. ${fix}, then run this again.`;
  }
  if (failure.reason === 'no-git') return NO_GIT[failure.cause];
  return {
    'no-commit':
      'there is no commit yet, so there is nothing to compare your changes with. Commit once, make your change, and run this again.',
    'no-base': `git has no commit called "${printable(given ?? '')}". Run "git log --oneline" to see the ones there are, or leave it out.`,
    'approval-base':
      'the commit this phase started on is not in this repository. Name another one at the end of the command; "git log --oneline" shows the ones there are.',
  }[failure.reason];
};

export type Listing = {
  readonly since: Since;
  readonly asked: Asked;
  readonly changed: number;
  readonly entries: readonly Entry[];
  readonly common: readonly string[];
  // The top the paths start at, when the command was run from a folder below it.
  readonly startsAt: string | null;
  readonly isBelowTop: boolean;
  readonly lastCommit: 'there' | 'shallow' | 'only';
};

export const entryLine = ({ path, line, names }: Entry): string =>
  `- ${printable(path)}:${line}  ${names.join(', ')}`;

export const moreWords = (count: number): string => `${count} more. Add --all to see them all.`;

export const startWords = (startsAt: string | null): readonly string[] =>
  startsAt === null ? [] : [`Paths start at ${printable(startsAt)}, not at the folder you are in.`];

export const LEADS =
  'These are leads, found by name: open each one and check that it still works. A file that depends on the change in another way is not here.';

const listLines = (entries: readonly Entry[], all: boolean): readonly string[] => {
  const shown = all ? entries : entries.slice(0, SHOWN);
  const more = entries.length - shown.length;
  return [...shown.map(entryLine), ...(more ? [moreWords(more)] : [])];
};

export const nothingChanged = (isBelowTop: boolean, since: string): string =>
  `Nothing ${isBelowTop ? 'in this project ' : ''}changed since ${since}`;

const LAST_COMMIT = {
  there: 'To check your last commit, run this again with HEAD~1 at the end.',
  shallow:
    'This is a shallow clone, which does not hold the commit before the last one. To check your last commit, run "git fetch --deepen=1", then run this again with HEAD~1 at the end.',
  only: 'There is no HEAD~1 yet, because this is the first commit. Make your change, then run this again.',
} as const;

const SHOWN_COMMON = 5;

// Without this, the change that reaches the most files would get the calmest answer.
export const commonWords = (common: readonly string[]): readonly string[] => {
  if (common.length === 0) return [];
  const more = common.length - SHOWN_COMMON;
  const names = common.slice(0, SHOWN_COMMON).join(', ');
  return [
    `Not listed, because more than 30 unchanged files use them: ${names}${more > 0 ? ` and ${more} more` : ''}. If you changed what one of them does, search the code for it.`,
  ];
};

export const unchangedWords = (
  since: string,
  { isBelowTop, lastCommit }: Pick<Listing, 'isBelowTop' | 'lastCommit'>,
): string =>
  `${nothingChanged(isBelowTop, since)}, so there is nothing to check. ${LAST_COMMIT[lastCommit]}`;

export const affectedReport = (listing: Listing): string => {
  const { since, asked, changed, entries, common, startsAt, isBelowTop, lastCommit } = listing;
  const compared = sinceWords(since, asked.base);
  if (changed === 0) return unchangedWords(compared, { isBelowTop, lastCommit });
  if (entries.length === 0) {
    return [
      `No unchanged file uses a ${common.length ? 'rare ' : ''}name from what changed since ${compared}.`,
      ...commonWords(common),
      'That does not prove nothing depends on it, because files are found by name only. If you changed an id, a format or a field, search the code for what reads it.',
    ].join('\n');
  }
  return [
    ...startWords(startsAt),
    `Files you did not change that use names from what changed since ${compared}:`,
    ...listLines(entries, asked.all),
    LEADS,
  ].join('\n');
};
