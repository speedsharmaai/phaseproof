// Asks git and the disk which tests are gone or switched off since the approval.
import { accessSync, constants, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, readOrDefault } from '../../kernel';
import { pluginFile } from '../../phase/io';
import { nameStatus, nulList, treeEntries, type NameStatus } from '../git-output';
import { isWatched } from '../skips';
import { allowedRemovals, isCommitId, removedTests, skippedInDiff } from '../tampering';
import { skippedInNewFile, type Skip, type Tampering } from '../tampering';
import { isTestFile, TEST_GLOBS } from '../test-files';
import { spawnGit } from './git';
import { isRegularFile } from './locks';

const SETTINGS = ['diff.noprefix=false', 'diff.mnemonicPrefix=false', 'diff.renameLimit=0'];
const CONFIG = ['core.quotePath=false', ...SETTINGS].flatMap((setting) => ['-c', setting]);

const git = (root: string, args: readonly string[], input?: string) =>
  spawnGit(root, ['--literal-pathspecs', ...CONFIG, ...args], input === undefined ? {} : { input });

const testDiff = (root: string, flags: readonly string[]) => {
  const order = `-O${pluginFile('scripts', 'lib', 'empty.order')}`;
  const plain = ['--no-ext-diff', '--no-textconv', '--text', '--no-color'];
  const prefixes = ['--src-prefix=a/', '--dst-prefix=b/', '--relative', order, '-M75%'];
  const args = ['diff', ...plain, ...prefixes, ...flags, '--', ...TEST_GLOBS];
  return spawnGit(root, ['--glob-pathspecs', ...CONFIG, ...args]);
};

const listed = (root: string, args: readonly string[]): string[] | null => {
  const result = git(root, args);
  return result.status === 0 ? nulList(result.stdout) : null;
};

const untrackedFiles = (root: string): string[] | null =>
  listed(root, ['ls-files', '--others', '--exclude-standard', '-z']);

const treeTests = (root: string, commit: string): Map<string, string> | null => {
  const result = git(root, ['ls-tree', '-r', '-z', commit, '--', '.']);
  if (result.status !== 0) return null;
  const tests = treeEntries(result.stdout).filter(
    ({ type, path }) => type === 'blob' && isTestFile(path),
  );
  return new Map(tests.map(({ path, oid }) => [path, oid]));
};

const statusSince = (root: string, range: readonly string[]): NameStatus[] | null => {
  const result = testDiff(root, ['--name-status', '-z', ...range]);
  return result.status === 0 ? nameStatus(result.stdout) : null;
};

const isReadable = (file: string): boolean => attempt(() => accessSync(file, constants.R_OK)).ok;

// The object id git would give each file that can be read.
const hashFiles = (root: string, all: readonly string[]): Map<string, string> | null => {
  const paths = all.filter((path) => isReadable(join(root, path)));
  if (!paths.length) return new Map();
  const args = ['hash-object', '--no-filters', '--stdin-paths'];
  const result = git(root, args, `${paths.join('\n')}\n`);
  if (result.status !== 0) return null;
  const oids = result.stdout.trim().split('\n');
  return new Map(paths.map((path, at) => [path, oids[at] ?? '']));
};

const removedSince = (root: string, base: string): string[] | null => {
  const head = treeTests(root, 'HEAD');
  const untracked = untrackedFiles(root);
  const tracked = listed(root, ['ls-files', '-z']);
  if (!head || !untracked || !tracked) return null;
  const committed = statusSince(root, [base, 'HEAD']);
  const staged = statusSince(root, ['--cached', 'HEAD']);
  if (!committed || !staged) return null;
  const isFile = (path: string): boolean => isRegularFile(join(root, path));
  const hashes = hashFiles(root, untracked.filter(isTestFile).filter(isFile));
  if (!hashes) return null;
  const movedTo = new Set(hashes.values());
  return removedTests({ head, tracked: new Set(tracked), committed, staged, movedTo, isFile });
};

const skippedSinceBase = (root: string, base: string) => {
  const result = testDiff(root, ['-U0', base]);
  const isRead = result.status === 0;
  return { isRead, skipped: isRead ? skippedInDiff(result.stdout) : [] };
};

// New files whose content is not committed already under another name.
const skippedInUntracked = (root: string, untracked: readonly string[]): Skip[] => {
  const fresh = untracked.filter(isWatched);
  const committed = new Set((treeTests(root, 'HEAD') ?? new Map()).values());
  const hashes = hashFiles(root, fresh) ?? new Map();
  return fresh
    .filter((path) => !committed.has(hashes.get(path)))
    .flatMap((path) => {
      const text = readOrDefault(() => readFileSync(join(root, path), 'utf8'), null);
      return text === null ? [] : skippedInNewFile(path, text);
    });
};

const skipsSince = (root: string, base: string) => {
  const untracked = untrackedFiles(root);
  const changed = skippedSinceBase(root, base);
  const skipped = [...changed.skipped, ...skippedInUntracked(root, untracked ?? [])];
  return { skipped, isIncomplete: !changed.isRead || !untracked };
};

const NO_BASE =
  'the approval has no valid base commit; /phaseproof:approve NN --new-base records one';
const NO_GIT = 'git is not available here, or this folder is no longer a git repository';

const whyNot = (root: string, base: string): Tampering | null => {
  if (git(root, ['rev-parse', '--git-dir']).status !== 0) return { unchecked: NO_GIT };
  const isThere = git(root, ['cat-file', '-e', `${base}^{commit}`]).status === 0;
  return isThere ? null : { unverifiable: base };
};

const compared = (root: string, base: string, allowList: unknown): Tampering | null => {
  const gone = removedSince(root, base);
  if (!gone) return { unchecked: 'git could not list the test files that changed since approval' };
  const isAllowed = allowedRemovals(allowList);
  const removed = gone.filter((path) => !isAllowed(path)).sort();
  const { skipped, isIncomplete } = skipsSince(root, base);
  const isClean = !removed.length && !skipped.length && !isIncomplete;
  return isClean ? null : { removed, skipped, incomplete: isIncomplete };
};

// Null when nothing is wrong, or before the first commit, when there is nothing to compare with.
export const testTampering = (
  root: string,
  base: unknown,
  allowList: unknown = '',
): Tampering | null => {
  if (base === null || base === undefined) return null;
  if (!isCommitId(base)) return { unchecked: NO_BASE };
  return whyNot(root, base) ?? compared(root, base, allowList);
};
