// The unchanged files that use what was changed. Reads files and runs git, and writes nothing.
import { attempt } from '../../kernel';
import { loadConfig } from '../../phase/io';
import { judgeFile, type Rules } from '../left-out';
import { allNames, type Change } from '../names';
import { commonNames, rank, type Entry, type Scan } from '../rank';
import { firstLines } from '../words';
import { findBase, isBelowTop, lastCommitAt, rootOf } from './base';
import type { Found, GitFailed, Unfound } from './base';
import { readChanges } from './changes';
import { contentAt, generatedFiles, trackedFiles, untrackedFiles } from './files';

export type Listed = {
  readonly ok: true;
  // Where every path starts: the top of the project, or of the repository without one.
  readonly root: string;
  readonly base: Found;
  readonly changes: readonly Change[];
  // All of them, in order.
  readonly entries: readonly Entry[];
  // Names from the change that too many files use to list them.
  readonly common: readonly string[];
  // The project is a folder below the top of the repository.
  readonly isBelowTop: boolean;
  readonly lastCommit: ReturnType<typeof lastCommitAt>;
};

export type Affected = Listed | Unfound;

type Search = {
  readonly docPaths: readonly string[];
  readonly names: ReadonlySet<string>;
  readonly changed: ReadonlySet<string>;
};

const scanFiles = (root: string, { docPaths, names, changed }: Search): readonly Scan[] => {
  if (names.size === 0) return [];
  const all = new Set([...trackedFiles(root), ...untrackedFiles(root)]);
  const paths = [...all].filter((path) => !changed.has(path));
  const generated = generatedFiles(root, paths);
  const rules: Rules = { docPaths, isGenerated: (path) => generated.has(path) };
  return paths.flatMap((path): readonly Scan[] => {
    const content = contentAt(root, path);
    const judged = content && judgeFile(path, content, rules);
    if (!judged?.kept) return [];
    return [{ path, lines: firstLines(judged.text, (word) => names.has(word)) }];
  });
};

const listFrom = (cwd: string, base: Found): Listed => {
  const root = rootOf(cwd);
  const { docPaths } = loadConfig(root);
  const changes = readChanges(root, base.commit, docPaths);
  const names = allNames(changes);
  const changed = new Set(changes.map(({ path }) => path));
  const scans = scanFiles(root, { docPaths, names, changed });
  const entries = rank(scans, names);
  const common = commonNames(scans, names);
  const place = { isBelowTop: isBelowTop(root), lastCommit: lastCommitAt(root) };
  return { ok: true, root, base, changes, entries, common, ...place };
};

export const listSince = <Missing extends Unfound>(
  cwd: string,
  found: Found | Missing,
): Listed | Missing | GitFailed => {
  if (!found.ok) return found;
  const listed = attempt(() => listFrom(cwd, found));
  return listed.ok ? listed.value : { ok: false, reason: 'git-failed', error: listed.error };
};

// `base` is a commit the caller names, or null for where the branch left the default branch.
export const listAffected = (cwd: string, base: string | null): Affected =>
  listSince<Unfound>(cwd, findBase(cwd, base));
