// Compares the code after a shell command with what was recorded before it.
import { rmSync } from 'node:fs';
import { isRecord, readOrDefault } from '../../kernel';
import { loadJson } from '../../kernel/io';
import { loadConfig } from '../../phase/io';
import {
  isSame,
  MAX_HASHED_TOTAL,
  recordedEntry,
  type Repo,
  type SnapshotEntry,
} from '../snapshot';
import type { Changes } from '../violation';
import { describeFiles } from './describe';
import { changedPaths, committedCode, headHashes, readRepo } from './repo';
import { isLink, snapshotFile, storeDir } from './snapshot';

type Before = ReadonlyMap<unknown, SnapshotEntry>;

const hasHash = (entry: SnapshotEntry | undefined): boolean => entry?.['hash'] !== undefined;

const differs = (before: Before, path: unknown, now: SnapshotEntry): boolean => {
  const recorded = before.get(path);
  return !recorded || !isSame(recorded, now);
};

// Dirty files that are new or no longer what they were.
const changedSince = (root: string, before: Before, after: Compared): string[] => {
  const paths = [...after.paths].sort();
  const known = paths.filter((path) => before.has(path));
  const wantsHash = (path: unknown): boolean => hasHash(before.get(path));
  const now = describeFiles(root, known, { total: after.total, wantsHash });
  const byPath = new Map(now.map((entry) => [entry.rel, entry]));
  return paths.filter((path) => {
    const entry = byPath.get(path);
    return !entry || differs(before, path, entry);
  });
};

// Files that are not dirty any more and are not what they were either.
const goneSince = (root: string, before: Before, paths: readonly string[]): unknown[] => {
  const now = new Set<unknown>(paths);
  return [...before.keys()].filter((path) => {
    if (now.has(path)) return false;
    const wantsHash = (): boolean => hasHash(before.get(path));
    const [entry] = describeFiles(root, [path], { total: MAX_HASHED_TOTAL, wantsHash });
    return entry !== undefined && differs(before, path, entry);
  });
};

// Of those, the ones whose old content is not what is committed now: that work is lost.
const discardedSince = (repo: Repo, before: Before, gone: readonly unknown[]): unknown[] => {
  const inHead = headHashes(
    repo,
    gone.filter((path) => hasHash(before.get(path))),
  );
  return gone.filter((path) => inHead.get(path) !== before.get(path)?.['hash']).sort();
};

type Compared = { readonly paths: readonly string[]; readonly total: number | null };

type Snapshot = Readonly<Record<string, unknown>>;

// The doc paths as they were when the command started, which it cannot have widened.
const docPathsOf = (root: string, { docPaths }: Snapshot): readonly unknown[] =>
  Array.isArray(docPaths) ? docPaths : loadConfig(root).docPaths;

const reported = (changes: Required<Changes>): Changes | null => {
  const { changed, committed, discarded } = changes;
  return changed.length || committed.length || discarded.length ? changes : null;
};

const compare = (root: string, record: Snapshot, entries: readonly unknown[]): Changes | null => {
  const repo = readRepo(root);
  if (!repo) return null;
  const { head, hash } = record;
  const docPaths = docPathsOf(root, record);
  const isMoved = head !== repo.head;
  const committed = isMoved ? committedCode(root, repo, { docPaths, from: head }) : [];
  const paths = changedPaths(root, repo, docPaths) ?? [];
  const before = new Map(entries.map(recordedEntry));
  const total = hash !== false ? MAX_HASHED_TOTAL : null;
  const changed = changedSince(root, before, { paths, total });
  const discarded = discardedSince(repo, before, goneSince(root, before, paths));
  const overwritten = changed.filter((path) => before.has(path));
  return reported({ changed, committed, discarded, overwritten });
};

// The record is used once, whatever comes of it.
export const verify = (root: string, id: unknown): Changes | null => {
  const folder = storeDir(root);
  if (!folder) return null;
  const file = snapshotFile(folder, root, id);
  if (isLink(file)) return null;
  // It has a line for every changed file, so it may be long.
  const record = readOrDefault(() => loadJson(file, Infinity), null);
  try {
    const entries = isRecord(record) ? record['entries'] : null;
    return isRecord(record) && Array.isArray(entries) ? compare(root, record, entries) : null;
  } finally {
    rmSync(file, { force: true });
  }
};
