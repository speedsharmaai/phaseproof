// The unchanged files that use what was changed. Reads files and runs git, and writes nothing.
import { attempt } from '../../kernel';
import { loadConfig } from '../../phase/io';
import { judgeFile, type Rules } from '../left-out';
import { allNames, type Change } from '../names';
import { rank, type Entry, type Scan } from '../rank';
import { firstLines } from '../words';
import { findBase, rootOf, type Base } from './base';
import { readChanges } from './changes';
import { contentAt, generatedFiles, trackedFiles, untrackedFiles } from './files';

export type Affected =
  | {
      readonly ok: true;
      // Where every path starts: the top of the project, or of the repository without one.
      readonly root: string;
      readonly base: Extract<Base, { ok: true }>;
      readonly changes: readonly Change[];
      // All of them, in order.
      readonly entries: readonly Entry[];
    }
  | { readonly ok: false; readonly reason: Extract<Base, { ok: false }>['reason'] }
  | { readonly ok: false; readonly reason: 'git-failed'; readonly error: unknown };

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

const listFrom = (cwd: string, base: Extract<Base, { ok: true }>): Affected => {
  const root = rootOf(cwd);
  const { docPaths } = loadConfig(root);
  const changes = readChanges(root, base.commit, docPaths);
  const names = allNames(changes);
  const changed = new Set(changes.map(({ path }) => path));
  const entries = rank(scanFiles(root, { docPaths, names, changed }), names);
  return { ok: true, root, base, changes, entries };
};

export const listSince = (cwd: string, found: Base): Affected => {
  if (!found.ok) return found;
  const listed = attempt(() => listFrom(cwd, found));
  return listed.ok ? listed.value : { ok: false, reason: 'git-failed', error: listed.error };
};

// `base` is a commit the caller names, or null for where the branch left the default branch.
export const listAffected = (cwd: string, base: string | null): Affected =>
  listSince(cwd, findBase(cwd, base));
