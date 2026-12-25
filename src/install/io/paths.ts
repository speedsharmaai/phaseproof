// Whether install can write at a path without following a link or overwriting a folder.
import { accessSync, constants, existsSync, lstatSync, statSync, type Stats } from 'node:fs';
import { dirname, join } from 'node:path';
import { attempt, field } from '../../kernel';

const REASONS: Readonly<Record<string, string>> = {
  EACCES: 'is read-only for this user',
  EPERM: 'is read-only for this user',
  EROFS: 'is on a read-only disk',
  EISDIR: 'is a folder where a file should be',
  ENOTDIR: 'has a file where a folder should be',
};

const reason = (error: unknown): string => {
  const code = field(error, 'code');
  return REASONS[`${code}`] ?? `cannot be used (${code ?? field(error, 'message')})`;
};

const writableDir = (dir: string): string | null => {
  const found = attempt(() => {
    accessSync(dir, constants.W_OK | constants.X_OK);
    return statSync(dir).isDirectory();
  });
  if (found.ok) return found.value ? null : 'has a file where a folder should be';
  const isMissing = field(found.error, 'code') === 'ENOENT';
  if (!isMissing || dirname(dir) === dir) return reason(found.error);
  return writableDir(dirname(dir));
};

const fileProblem = (at: string, found: Stats): string | null => {
  if (!found.isFile()) return 'is a folder where a file should be';
  const writable = attempt(() => accessSync(at, constants.W_OK));
  return writable.ok ? null : reason(writable.error);
};

type Part = { readonly at: string; readonly shown: string; readonly isLast: boolean };

const partProblem = ({ shown, isLast, at }: Part, found: Stats): string | null => {
  if (found.isSymbolicLink()) return `${shown} is a link`;
  if (isLast) return fileProblem(at, found);
  return found.isDirectory() ? null : `${shown} is a file where a folder should be`;
};

export const problemWith = (root: string, rel: string): string | null => {
  const parts = rel.split('/');
  for (const index of parts.keys()) {
    const at = join(root, ...parts.slice(0, index + 1));
    const found = attempt(() => lstatSync(at));
    if (!found.ok) {
      const isMissing = field(found.error, 'code') === 'ENOENT';
      return isMissing ? writableDir(dirname(at)) : reason(found.error);
    }
    const shown = parts.slice(0, index + 1).join('/');
    const why = partProblem({ at, shown, isLast: index === parts.length - 1 }, found.value);
    if (why) return why;
  }
  return null;
};

export const missingDirs = (root: string, rel: string): string[] => {
  const parts = rel.split('/').slice(0, -1);
  return parts
    .map((_, index) => parts.slice(0, index + 1).join('/'))
    .filter((folder) => !existsSync(join(root, folder)));
};
