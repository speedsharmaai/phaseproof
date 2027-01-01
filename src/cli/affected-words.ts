// What `affected` says, for people who have never heard of phaseproof.
import type { Entry } from '../affected';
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
  | { readonly reason: 'no-git' | 'no-commit' | 'no-base' | 'approval-base' }
  | { readonly reason: 'git-failed'; readonly error: unknown };

const gitSaid = (error: unknown): string => {
  const [first = ''] = (error instanceof Error ? error.message : String(error)).trim().split('\n');
  return printable(first);
};

export const affectedRefusal = (failure: Failure, given: string | null): string => {
  if (failure.reason === 'git-failed') {
    return `nothing was listed, because git could not read this repository (${gitSaid(failure.error)}). Run "git status" here to see what is wrong, then run this again.`;
  }
  return {
    'no-git':
      'this folder is not a git repository, so there is nothing to compare your changes with. Run this inside a git repository, or make one with "git init" and commit once.',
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
  // The top the paths start at, when the command was run from a folder below it.
  readonly startsAt: string | null;
};

const entryLine = ({ path, line, names }: Entry): string =>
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

export const affectedReport = ({ since, asked, changed, entries, startsAt }: Listing): string => {
  const compared = sinceWords(since, asked.base);
  if (changed === 0) {
    return `Nothing changed since ${compared}, so there is nothing to check. To check your last commit, run this again with HEAD~1 at the end.`;
  }
  if (entries.length === 0) {
    return [
      `No unchanged file uses a name from what changed since ${compared}.`,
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
