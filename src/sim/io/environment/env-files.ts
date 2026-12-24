// The env files of a project, nearest first. What could not be looked at is named, never passed
// over.
import { readdirSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { attempt } from '../../../kernel';

export const MAX_ENV_FILES = 200;
const MAX_DIRS = 5000;
const ENV_FILE = /^\.env(\..*)?$|\.env$|^\.envrc$/;
const SKIP_DIRS = new Set(['node_modules', '.git', '.phaseproof', 'vendor']);

export type EnvFiles = {
  readonly files: string[];
  readonly skipped: string[];
  readonly unreadable: string[];
  // Folders past the limit, which were not looked into.
  readonly unsearched: number;
};

const entriesOf = (folder: string): Dirent[] | null => {
  const read = attempt(() => readdirSync(folder, { withFileTypes: true }));
  return read.ok ? read.value.sort((x, y) => (x.name < y.name ? -1 : 1)) : null;
};

type Lists = {
  readonly files: string[];
  readonly skipped: string[];
  // The folders still to read, and those read.
  readonly folders: string[];
};

const take = ({ files, skipped, folders }: Lists, rel: string, entry: Dirent): void => {
  const path = rel ? `${rel}/${entry.name}` : entry.name;
  if (entry.isDirectory()) {
    if (!SKIP_DIRS.has(entry.name)) folders.push(path);
  } else if (ENV_FILE.test(entry.name)) {
    (files.length < MAX_ENV_FILES ? files : skipped).push(path);
  }
};

export const envFiles = (root: string): EnvFiles => {
  // A queue, so the nearest folders are read first: the loop reaches what is added to it.
  const lists: Lists = { files: [], skipped: [], folders: [''] };
  const unreadable: string[] = [];
  for (const [at, rel] of lists.folders.entries()) {
    if (at >= MAX_DIRS) break;
    const entries = entriesOf(join(root, rel));
    if (!entries) unreadable.push(`${rel || '.'}/`);
    for (const entry of entries ?? []) take(lists, rel, entry);
  }
  const { files, skipped, folders } = lists;
  const unsearched = Math.max(0, folders.length - MAX_DIRS);
  return { files: files.sort(), skipped, unreadable, unsearched };
};
