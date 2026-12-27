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

// The names of a folder's entries the test takes, as paths from the root.
const paths = (rel: string, entries: readonly Dirent[], takes: (entry: Dirent) => boolean) =>
  entries.filter(takes).map(({ name }) => (rel ? `${rel}/${name}` : name));

const isSearched = (entry: Dirent): boolean => entry.isDirectory() && !SKIP_DIRS.has(entry.name);

const isEnvFile = (entry: Dirent): boolean => !entry.isDirectory() && ENV_FILE.test(entry.name);

type Looked = {
  readonly folders: readonly string[];
  readonly files: readonly string[];
  readonly unreadable: readonly string[];
};

const lookInto = (root: string, rel: string): Looked => {
  const entries = entriesOf(join(root, rel));
  if (!entries) return { folders: [], files: [], unreadable: [`${rel || '.'}/`] };
  const folders = paths(rel, entries, isSearched);
  return { folders, files: paths(rel, entries, isEnvFile), unreadable: [] };
};

export const envFiles = (root: string): EnvFiles => {
  // A queue, so the nearest folders are read first: the loop reaches what is added to it.
  const folders = [''];
  const found: string[] = [];
  const unreadable: string[] = [];
  for (const [at, rel] of folders.entries()) {
    if (at >= MAX_DIRS) break;
    const looked = lookInto(root, rel);
    for (const folder of looked.folders) folders.push(folder);
    for (const file of looked.files) found.push(file);
    for (const folder of looked.unreadable) unreadable.push(folder);
  }
  const unsearched = Math.max(0, folders.length - MAX_DIRS);
  const files = found.slice(0, MAX_ENV_FILES).sort();
  return { files, skipped: found.slice(MAX_ENV_FILES), unreadable, unsearched };
};
