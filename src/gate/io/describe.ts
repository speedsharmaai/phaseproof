// What the files of a snapshot look like on disk.
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, sha256 } from '../../kernel';
import { withinBudget, type Entry } from '../snapshot';

type Looked = { readonly path: unknown; readonly entry: Entry };

type FileEntry = Extract<Entry, { kind: 'file' }>;

const look = (root: string, path: unknown): Looked => {
  if (typeof path !== 'string') return { path, entry: { rel: path, kind: 'gone' } };
  const file = join(root, path);
  const found = attempt(() => lstatSync(file));
  if (!found.ok) return { path, entry: { rel: path, kind: 'gone' } };
  const stats = found.value;
  if (stats.isSymbolicLink()) {
    return { path, entry: { rel: path, kind: 'link', target: readlinkSync(file) } };
  }
  if (!stats.isFile()) return { path, entry: { rel: path, kind: 'other' } };
  const { size, mtimeMs: mtime } = stats;
  return { path, entry: { rel: path, kind: 'file', size, mtime } };
};

// A file that cannot be read stays known by its size and time.
const hashed = (root: string, entry: FileEntry): FileEntry => {
  const read = attempt(() => sha256(readFileSync(join(root, entry.rel))));
  return read.ok ? { rel: entry.rel, kind: 'file', hash: read.value } : entry;
};

export type Wanted = {
  // Null when no file is to be hashed.
  readonly total: number | null;
  readonly wantsHash: (path: unknown) => boolean;
};

export const describeFiles = (
  root: string,
  paths: readonly unknown[],
  { total, wantsHash }: Wanted,
): Entry[] => {
  const looked = paths.map((path) => look(root, path));
  const candidates = looked.flatMap(({ entry }) =>
    entry.kind === 'file' && 'size' in entry && wantsHash(entry.rel)
      ? [{ path: entry.rel, size: entry.size }]
      : [],
  );
  const chosen = total === null ? new Set<string>() : withinBudget(candidates, total);
  return looked.map(({ entry }) =>
    entry.kind === 'file' && chosen.has(entry.rel) ? hashed(root, entry) : entry,
  );
};
