// What a shell command changed: the code as it was before it, against the code as it is after.
import { inStateDir, isDoc } from '../phase';
import { isRecord } from '../kernel';

export type Entry =
  // A damaged record can name something that is not a path, and nothing is there.
  | { readonly rel: unknown; readonly kind: 'gone' }
  | { readonly rel: string; readonly kind: 'link'; readonly target: string }
  | { readonly rel: string; readonly kind: 'other' }
  | { readonly rel: string; readonly kind: 'file'; readonly size: number; readonly mtime: number }
  | { readonly rel: string; readonly kind: 'file'; readonly hash: string };

export type SnapshotEntry = Readonly<Record<string, unknown>>;

// A file is compared by its content where both sides have it, else by size and time.
export const isSame = (before: SnapshotEntry, now: SnapshotEntry): boolean => {
  if (before['kind'] !== now['kind']) return false;
  if (before['kind'] === 'link') return before['target'] === now['target'];
  if (before['kind'] !== 'file') return true;
  if (before['hash'] !== undefined && now['hash'] !== undefined) {
    return before['hash'] === now['hash'];
  }
  return before['size'] === now['size'] && before['mtime'] === now['mtime'];
};

// What a stored entry is filed under. One that names no file is filed all the same and matches no
// file; only an empty one (null) stops the report. Both are what 1.0.3 did with a damaged record.
export const recordedEntry = (entry: unknown): readonly [unknown, SnapshotEntry] => {
  if (entry === null || entry === undefined) throw new TypeError('a snapshot entry is empty');
  const fields = isRecord(entry) ? entry : {};
  return [fields['rel'], fields];
};

export type Repo = { readonly top: string; readonly prefix: string; readonly head: string | null };

// Paths from the top of the repository, kept when they are code inside the project.
export const codePaths = (
  { prefix }: Repo,
  docPaths: readonly unknown[],
  topPaths: readonly string[],
): string[] => {
  const inProject = topPaths
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length).replace(/\/$/, ''));
  return [...new Set(inProject)].filter(
    (path) => path && !inStateDir(path) && !isDoc(path, docPaths),
  );
};

export const MAX_HASHED_BYTES = 1024 * 1024;
export const MAX_HASHED_TOTAL = 64 * 1024 * 1024;

type Sized = { readonly path: string; readonly size: number };

type Budget = { readonly left: number; readonly chosen: Set<string> };

const spend = ({ left, chosen }: Budget, { path, size }: Sized): Budget => {
  if (size > MAX_HASHED_BYTES || left < size) return { left, chosen };
  chosen.add(path);
  return { left: left - size, chosen };
};

// Which files get a content hash: in order, while they fit in what is left of the total.
export const withinBudget = (files: readonly Sized[], total: number): Set<string> =>
  files.reduce(spend, { left: total, chosen: new Set<string>() }).chosen;

const SNAPSHOT_FILE = /^[0-9a-f]{12}-[\w.-]+\.json(\.tmp)?$/;
const SNAPSHOT_TTL_MS = 24 * 60 * 60 * 1000;

export const isSnapshotName = (name: string): boolean => SNAPSHOT_FILE.test(name);

export const isExpired = (modifiedMs: number, nowMs: number): boolean =>
  nowMs - modifiedMs > SNAPSHOT_TTL_MS;

export const snapshotName = (projectHash: string, id: unknown): string =>
  `${projectHash.slice(0, 12)}-${String(id).replace(/[^\w.-]/g, '_')}.json`;
