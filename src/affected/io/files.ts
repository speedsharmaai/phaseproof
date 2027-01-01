// The files of the working tree, and what git and the disk say about each.
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nulList } from '../../gate';
import { spawnGit, type GitCall } from '../../gate/io';
import { attempt, readOrDefault } from '../../kernel';
import { generatedIn } from '../diff';
import type { Content } from '../left-out';
import { gitEnv } from './git-env';

// Throws, because an answer git did not give must not read as "nothing".
export const gitOutput = (root: string, args: readonly string[], call?: GitCall): string => {
  const result = spawnGit(root, ['-c', 'core.quotePath=false', ...args], {
    ...call,
    env: gitEnv(),
  });
  if (result.status !== 0) {
    throw new Error(`git failed: ${result.stderr || result.error?.message}`);
  }
  return result.stdout;
};

export const untrackedFiles = (root: string): readonly string[] =>
  nulList(gitOutput(root, ['ls-files', '-z', '--others', '--exclude-standard']));

export const trackedFiles = (root: string): readonly string[] =>
  nulList(gitOutput(root, ['ls-files', '-z', '--cached']));

export const generatedFiles = (root: string, paths: readonly string[]): ReadonlySet<string> => {
  if (paths.length === 0) return new Set();
  const input = paths.map((path) => `${path}\0`).join('');
  const args = ['check-attr', '-z', '--stdin', 'linguist-generated'];
  return generatedIn(gitOutput(root, args, { input }));
};

// Null for anything that is not a file of its own: a link may lead anywhere.
export const contentAt = (root: string, path: string): Content | null => {
  const file = join(root, path);
  const found = attempt(() => lstatSync(file));
  if (!found.ok || !found.value.isFile()) return null;
  return {
    size: found.value.size,
    read: () => readOrDefault(() => readFileSync(file, 'utf8'), null),
  };
};
