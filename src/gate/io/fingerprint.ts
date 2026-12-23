// Reads the content of every code file that differs from a commit.
import { lstatSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { readOrDefault, sha256 } from '../../kernel';
import { loadConfig, scopeHash } from '../../phase/io';
import { foldedFingerprint, isCodeFile, type Fingerprint, type Hashes } from '../fingerprint';
import { nulList } from '../git-output';
import { isCommitId } from '../tampering';
import { LITERAL, spawnGit } from './git';

const git = (root: string, args: readonly string[], input?: string) =>
  spawnGit(root, [...LITERAL, ...args], input === undefined ? {} : { input });

type Git = ReturnType<typeof git>;

const hasTimedOut = (result: Git): boolean => Boolean(result.error || result.signal);

// What stands in for the content of a path that is not a plain file, or null for one that is.
const standIn = (file: string): string | null =>
  readOrDefault(() => {
    const found = lstatSync(file);
    if (found.isSymbolicLink()) return `link:${sha256(readlinkSync(file))}`;
    return found.isFile() ? null : 'not-a-file';
  }, 'deleted');

type Read = { readonly hashes: Hashes | null; readonly hasTimedOut: boolean };

// The object id of each plain file, in one call. git reads one path per line.
const objectIds = (root: string, paths: readonly string[]): Read => {
  if (!paths.length) return { hashes: {}, hasTimedOut: false };
  if (paths.some((path) => path.includes('\n'))) return { hashes: null, hasTimedOut: false };
  const input = `${paths.map((path) => join(root, path)).join('\n')}\n`;
  const result = git(root, ['hash-object', '--no-filters', '--stdin-paths'], input);
  const oids = result.status === 0 ? result.stdout.trim().split('\n') : [];
  const hashes =
    oids.length === paths.length
      ? Object.fromEntries(paths.map((path, at) => [path, oids[at] ?? '']))
      : null;
  return { hashes, hasTimedOut: hasTimedOut(result) };
};

const contentHashes = (root: string, paths: readonly string[]): Read => {
  const looked = paths.map((path) => [path, standIn(join(root, path))] as const);
  const others = looked.flatMap(([path, found]) =>
    found === null ? [] : [[path, found] as const],
  );
  const plain = looked.filter(([, found]) => found === null).map(([path]) => path);
  const read = objectIds(root, plain);
  const hashes = read.hashes && { ...Object.fromEntries(others), ...read.hashes };
  return { hashes, hasTimedOut: read.hasTimedOut };
};

export type Reading =
  | { readonly fingerprint: Fingerprint }
  | { readonly fingerprint: null; readonly reason: string | undefined };

const failed = (reason?: string): Reading => ({ fingerprint: null, reason });

const LATE_LISTING = 'git took longer than 20 seconds to list the changed files';
const LATE_HASHING = 'git took longer than 20 seconds to hash the changed files';

// The files that differ from the commit, and those git does not know, without the documents.
const changedCode = (root: string, base: string) => {
  const { docPaths } = loadConfig(root);
  const flags = ['--no-ext-diff', '--no-textconv', '--no-renames', '--relative', '--name-only'];
  const diff = git(root, ['diff', ...flags, '-z', base, '--', '.']);
  const others = git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.']);
  const isLate = hasTimedOut(diff) || hasTimedOut(others);
  const codeOf = (result: Git): string[] =>
    nulList(result.stdout).filter((path) => isCodeFile(path, docPaths));
  const isListed = diff.status === 0 && others.status === 0;
  const files = isListed ? { tracked: codeOf(diff), untracked: codeOf(others) } : null;
  return { files, reason: isLate ? LATE_LISTING : undefined };
};

export const readFingerprint = (root: string, base: unknown): Reading => {
  if (!isCommitId(base)) return failed();
  const { files, reason } = changedCode(root, base);
  if (!files) return failed(reason);
  const tracked = contentHashes(root, files.tracked);
  const untracked = contentHashes(root, files.untracked);
  if (tracked.hashes && untracked.hashes) {
    return { fingerprint: { tracked: tracked.hashes, untracked: untracked.hashes } };
  }
  const isSlow = tracked.hasTimedOut || untracked.hasTimedOut;
  return failed(isSlow ? LATE_HASHING : reason);
};

export const codeFingerprint = (root: string, base: unknown): Fingerprint | null =>
  readFingerprint(root, base).fingerprint;

export type Reviewed = { readonly kind: string; readonly base?: unknown };

// What a review of this kind saw: the signed docs, or the code.
export const fingerprintOf = (
  root: string,
  phase: string,
  { kind, base }: Reviewed,
): string | null => {
  if (kind === 'docs') return scopeHash(root, phase);
  const fingerprint = codeFingerprint(root, base);
  return fingerprint && foldedFingerprint(fingerprint);
};
