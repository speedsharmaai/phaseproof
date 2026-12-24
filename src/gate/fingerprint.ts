// The content of every code file that differs from a commit, and how two of those compare.
import { inStateDir, isDoc } from '../phase';
import { isRecord, sha256 } from '../kernel';

export type Hashes = Readonly<Record<string, string>>;

export type Fingerprint = { readonly tracked: Hashes; readonly untracked: Hashes };

export type Drift = { readonly changed: readonly string[]; readonly fresh: readonly string[] };

export const isCodeFile = (relativePath: string, docPaths: readonly string[]): boolean =>
  !inStateDir(relativePath) && !isDoc(relativePath, docPaths);

const isHashes = (value: unknown): value is Hashes =>
  isRecord(value) && Object.values(value).every((hash) => typeof hash === 'string');

export const isFingerprint = (value: unknown): value is Fingerprint =>
  isRecord(value) && isHashes(value['tracked']) && isHashes(value['untracked']);

const sideOf = (fingerprint: Fingerprint, path: string): 'tracked' | 'untracked' | null => {
  if (Object.hasOwn(fingerprint.tracked, path)) return 'tracked';
  return Object.hasOwn(fingerprint.untracked, path) ? 'untracked' : null;
};

const hashOf = (fingerprint: Fingerprint, path: string): string | undefined =>
  Object.hasOwn(fingerprint.tracked, path)
    ? fingerprint.tracked[path]
    : fingerprint.untracked[path];

const pathsOf = ({ tracked, untracked }: Fingerprint): string[] => [
  ...Object.keys(tracked),
  ...Object.keys(untracked),
];

export const driftSince = (before: Fingerprint, now: Fingerprint): Drift => {
  const paths = [...new Set([...pathsOf(before), ...pathsOf(now)])].sort();
  const moved = paths.filter((path) => {
    const isKept = sideOf(before, path) !== null && sideOf(now, path) !== null;
    return !isKept || hashOf(before, path) !== hashOf(now, path);
  });
  // Fresh: not there when it was reviewed, and not added to git since.
  const isKnown = (path: string): boolean =>
    sideOf(before, path) !== null || sideOf(now, path) === 'tracked';
  return { changed: moved.filter(isKnown), fresh: moved.filter((path) => !isKnown(path)) };
};

// One list: adding or committing a new file unchanged must not change the fingerprint. The empty
// second list keeps earlier hashes of committed code.
export const foldedFingerprint = ({ tracked, untracked }: Fingerprint): string => {
  const entries = Object.entries({ ...tracked, ...untracked });
  return sha256(JSON.stringify([entries.sort(([a], [b]) => (a < b ? -1 : 1)), []]));
};

export const firstFew = (paths: readonly unknown[], shown: number): string =>
  `${paths.slice(0, shown).join(', ')}${paths.length > shown ? ` and ${paths.length - shown} more` : ''}`;
