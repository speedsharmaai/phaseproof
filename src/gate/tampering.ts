// Tests that are gone or switched off since the approval, from what git and the disk say.
import type { NameStatus } from './git-output';
import { plusPath } from './git-output';
import { isSkipLine, isWatched } from './skips';
import { isTestFile } from './test-files';

export type Skip = { readonly file: string; readonly line: string };

export type Tampering =
  | { readonly unchecked: string }
  | { readonly unverifiable: string }
  | {
      readonly removed: readonly string[];
      readonly skipped: readonly Skip[];
      readonly incomplete: boolean;
    };

const SHOWN = 120;

const skip = (file: string, line: string): Skip => ({ file, line: line.trim().slice(0, SHOWN) });

// The added lines under one "+++" header that switch a test off.
const skippedInSection = ([header = '', ...lines]: readonly string[]): Skip[] => {
  const file = plusPath(header);
  if (!file || !isWatched(file)) return [];
  return lines
    .filter((line) => line.startsWith('+') && isSkipLine(file, line.slice(1)))
    .map((line) => skip(file, line.slice(1)));
};

export const skippedInDiff = (diff: string): Skip[] => {
  const lines = diff.split('\n');
  const starts = lines.flatMap((line, at) =>
    line.startsWith('+++ ') && lines[at - 1]?.startsWith('--- ') ? [at] : [],
  );
  return starts.flatMap((start, at) => skippedInSection(lines.slice(start, starts[at + 1])));
};

// A file git does not know yet is all added lines. The first one that matters is enough.
export const skippedInNewFile = (file: string, text: string): Skip[] => {
  const hit = text.split('\n').find((line) => isSkipLine(file, line));
  return hit ? [skip(file, hit)] : [];
};

const deletedIn = (entries: readonly NameStatus[]): string[] =>
  entries
    .filter(
      ({ code, from, to }) =>
        isTestFile(from) && (code === 'D' || (code === 'R' && !isTestFile(to))),
    )
    .map(({ from }) => from);

export type TestState = {
  // The test files of the last commit, each with its object id.
  readonly head: ReadonlyMap<string, string>;
  readonly tracked: ReadonlySet<string>;
  readonly committed: readonly NameStatus[];
  readonly staged: readonly NameStatus[];
  // Object ids of the test files git does not know yet: a test that only moved is one of them.
  readonly movedTo: ReadonlySet<string>;
  readonly isFile: (path: string) => boolean;
};

const goneFromDisk = ({ head, staged, movedTo, isFile }: TestState): string[] => {
  const stagedAway = new Set(
    staged
      .filter(({ code, to }) => code === 'R' && isTestFile(to) && isFile(to))
      .map(({ from }) => from),
  );
  return [...head.keys()].filter(
    (path) => !isFile(path) && !stagedAway.has(path) && !movedTo.has(head.get(path) ?? ''),
  );
};

export const removedTests = (state: TestState): string[] => {
  const { tracked, committed, staged, isFile } = state;
  const isLost = (path: string): boolean => !tracked.has(path) || !isFile(path);
  const stagedLost = staged
    .filter(({ code, from, to }) => code === 'R' && isTestFile(from) && !isFile(to))
    .map(({ from }) => from);
  const deleted = [...deletedIn(committed), ...deletedIn(staged)].filter(isLost);
  return [...new Set([...deleted, ...stagedLost, ...goneFromDisk(state)])];
};

// What the scope's "Removes tests" line lets go: a file by name, a folder by a closing slash.
export const allowedRemovals = (list: unknown): ((path: string) => boolean) => {
  const items = String(list ?? '')
    .split(/[,\n]+/)
    .map((item) => item.trim().replace(/^`|`$/g, ''))
    .filter((item) => item && item.toLowerCase() !== 'none');
  return (path) =>
    items.some((item) => path === item || (item.endsWith('/') && path.startsWith(item)));
};

// Before the first commit there is no base, which is not a fault.
export const isCommitId = (base: unknown): base is string =>
  typeof base === 'string' && /^[0-9a-f]{7,64}$/.test(base);
