import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readOrDefault } from '../../kernel';
import { loadConfig } from '../../phase/io';
import { countsForBudget, linesIn, type Size } from '../budget';
import { nulList, numstat } from '../git-output';
import { isCommitId } from '../tampering';
import { LITERAL, spawnGit } from './git';

const MAX_COUNTED_BYTES = 1024 * 1024;

const lineCount = (file: string): number =>
  readOrDefault(() => {
    const found = lstatSync(file);
    if (!found.isFile() || found.size > MAX_COUNTED_BYTES) return 0;
    return linesIn(readFileSync(file, 'utf8'));
  }, 0);

const changes = (root: string, base: string) => {
  const flags = ['--no-ext-diff', '--no-textconv', '-M', '--relative', '--numstat', '-z'];
  const tracked = spawnGit(root, [...LITERAL, 'diff', ...flags, base, '--', '.']);
  const listing = [...LITERAL, 'ls-files', '--others', '--exclude-standard', '-z', '--', '.'];
  const untracked = spawnGit(root, listing);
  if (tracked.status !== 0 || untracked.status !== 0) return null;
  return { tracked: numstat(tracked.stdout), untracked: nulList(untracked.stdout) };
};

// Lines added and deleted and files touched since the approval, or null when git cannot say.
export const measure = (root: string, base: unknown): Size | null => {
  if (!isCommitId(base)) return null;
  const { docPaths } = loadConfig(root);
  const found = changes(root, base);
  if (!found) return null;
  const isCounted = (path: string): boolean => Boolean(path) && countsForBudget(path, docPaths);
  const tracked = found.tracked.filter(({ path }) => isCounted(path));
  const files = new Set(tracked.map(({ path }) => path));
  const untracked = found.untracked.filter((path) => isCounted(path) && !files.has(path));
  const newLines = untracked.reduce((sum, path) => sum + lineCount(join(root, path)), 0);
  return {
    lines: tracked.reduce((sum, entry) => sum + entry.changedLines, newLines),
    files: new Set([...files, ...untracked]).size,
  };
};
