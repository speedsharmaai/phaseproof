// Why nothing was compared, in the words the command and the gate share.
import { printable } from '../kernel';

export type NoGit = 'no-repository' | 'no-work-tree' | 'no-program';

export type Uncompared =
  | { readonly ok: false; readonly reason: 'no-git'; readonly cause: NoGit }
  | { readonly ok: false; readonly reason: 'no-commit' | 'approval-base' };

const NO_GIT: Readonly<Record<NoGit, string>> = {
  'no-repository': 'this folder is not a git repository',
  'no-work-tree':
    'there are no checked-out files here (this is a bare repository, or the inside of .git)',
  'no-program': 'git is not installed, or is not on PATH',
};

export const notCompared = (why: Uncompared): string => {
  if (why.reason === 'no-git') return NO_GIT[why.cause];
  return why.reason === 'no-commit'
    ? 'there is no commit yet'
    : 'the commit this phase started on is not there to compare with';
};

// The first line git printed, which names the file or the setting it stopped at.
export const gitSaid = (error: unknown): string => {
  const [first = ''] = (error instanceof Error ? error.message : String(error)).trim().split('\n');
  return printable(first);
};

export class UnreadableFile extends Error {}

// What stopped the comparison, and what to do about it.
export const whatFailed = (error: unknown): { readonly why: string; readonly fix: string } =>
  error instanceof UnreadableFile
    ? {
        why: `${printable(error.message)} could not be read`,
        fix: 'Give yourself permission to read it',
      }
    : {
        why: `git could not read this repository (${gitSaid(error)})`,
        fix: 'Run "git status" here to see what is wrong',
      };
