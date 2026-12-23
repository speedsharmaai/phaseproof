// Records the dirty code before a shell command runs, inside .git, where git clean and stash
// cannot reach it.
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { attempt, readOrDefault, sha256 } from '../../kernel';
import { loadConfig } from '../../phase/io';
import { isExpired, isSnapshotName, MAX_HASHED_TOTAL, snapshotName } from '../snapshot';
import { describeFiles } from './describe';
import { changedPaths, gitPath, readRepo } from './repo';

const MAX_HASHED_FILES = 2000;

const isRealFolder = (path: string): boolean =>
  readOrDefault(() => {
    const stats = lstatSync(path);
    return stats.isDirectory() && !stats.isSymbolicLink();
  }, false);

export const isLink = (path: string): boolean =>
  readOrDefault(() => lstatSync(path).isSymbolicLink(), false);

// Null without git, or where something other than a real folder is in the way.
export const storeDir = (root: string): string | null => {
  const path = gitPath(root);
  if (path === null) return null;
  const folder = resolve(root, path);
  if (existsSync(folder) || isLink(folder)) return isRealFolder(folder) ? folder : null;
  return folder;
};

export const snapshotFile = (folder: string, root: string, id: unknown): string =>
  join(folder, snapshotName(sha256(resolve(root)), id));

// Removes snapshots whose command never reported back. One that cannot be removed waits.
const prune = (folder: string): void => {
  if (!isRealFolder(folder)) return;
  for (const name of readdirSync(folder).filter(isSnapshotName)) {
    attempt(() => {
      const stats = lstatSync(join(folder, name));
      if (stats.isFile() && isExpired(stats.mtimeMs, Date.now())) {
        rmSync(join(folder, name), { force: true });
      }
    });
  }
};

// A new file under a temporary name, so that nothing planted at that name is written through.
const writeFresh = (file: string, content: string): void => {
  rmSync(`${file}.tmp`, { force: true });
  writeFileSync(`${file}.tmp`, content, { flag: 'wx' });
  renameSync(`${file}.tmp`, file);
};

const readBefore = (root: string) => {
  const folder = storeDir(root);
  if (!folder) return null;
  const repo = readRepo(root);
  if (!repo) return null;
  const { docPaths } = loadConfig(root);
  const paths = changedPaths(root, repo, docPaths);
  return paths && { folder, head: repo.head, docPaths, paths };
};

// False when there is nothing to report against later.
export const snapshot = (
  root: string,
  id: unknown,
  { background = false }: { readonly background?: boolean } = {},
): boolean => {
  if (!id || background) return false;
  const before = readBefore(root);
  if (!before) return false;
  const { folder, head, docPaths, paths } = before;
  mkdirSync(folder, { recursive: true });
  if (!isRealFolder(folder)) return false;
  prune(folder);
  const hash = paths.length <= MAX_HASHED_FILES;
  const total = hash ? MAX_HASHED_TOTAL : null;
  const entries = describeFiles(root, paths, { total, wantsHash: () => true });
  const record = { at: new Date().toISOString(), head, docPaths, hash, entries };
  writeFresh(snapshotFile(folder, root, id), JSON.stringify(record));
  return true;
};
