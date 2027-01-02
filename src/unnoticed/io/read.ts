// Each changed file, taken apart. Reads files and runs git, and writes nothing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { judgeFile, UnreadableFile, type Hunk, type LeftOut, type Rules } from '../../affected';
import { contentAt, generatedFiles, gitOutput, readDiff } from '../../affected/io';
import type { Diff, DiffedFile } from '../../affected/io';
import { linesWithEnds } from '../parts';
import { splitFile, type Changed, type SourceFile, type SplitFile } from '../split';
import { converterFor } from './converter';

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
// These are not the change the tests are asked about, so no line counts them.
const NOT_COUNTED: ReadonlySet<LeftOut | 'unreadable'> = new Set([
  'state',
  'docs',
  'test',
  'lockfile',
  'generated',
]);

export type Deleted = { readonly path: string; readonly base: string };

export type Split = {
  // Every changed file in JavaScript or TypeScript, also one without a part.
  readonly files: readonly SourceFile[];
  readonly deleted: readonly Deleted[];
  readonly notLooked: number;
  // Of any kind, so that "nothing changed" can be told from "nothing to try".
  readonly changed: number;
  readonly hasUncheckedTypes: boolean;
};

type Read =
  | { readonly kind: 'source'; readonly changed: Changed }
  | { readonly kind: 'deleted'; readonly deleted: Deleted }
  | { readonly kind: 'not-looked' | 'not-counted' };

type Place = { readonly root: string; readonly rules: Rules; readonly hunks: Diff['hunks'] };

const NOT_LOOKED: Read = { kind: 'not-looked' };

const blob = (root: string, id: string | null): string =>
  id === null ? '' : gitOutput(root, ['cat-file', 'blob', id]);

// Bytes that are not UTF-8 would not come back as they were.
const isExact = (file: string, text: string): boolean =>
  !text.includes('\ufffd') || Buffer.from(text, 'utf8').equals(readFileSync(file));

const whole = (text: string): readonly Hunk[] => {
  const count = linesWithEnds(text).length;
  return count === 0 ? [] : [{ oldAt: 0, oldCount: 0, at: 1, count }];
};

// The text as it is now, and null where it is not one that is tried.
const textNow = (root: string, path: string, rules: Rules): string | null => {
  const content = contentAt(root, path);
  if (content === null) return null;
  const judged = judgeFile(path, content, rules);
  if (judged.kept) return judged.text;
  if (judged.why === 'unreadable') throw new UnreadableFile(path);
  return null;
};

const presentFile = (place: Place, file: DiffedFile): Read => {
  const { root, rules, hunks } = place;
  const { path, from, oldId } = file;
  const current = textNow(root, path, rules);
  const base = blob(root, oldId);
  if (current === null || base.includes('\ufffd') || !isExact(join(root, path), current)) {
    return NOT_LOOKED;
  }
  const renamed = from === null ? 'changed' : 'moved';
  const kind = oldId === null ? 'new' : renamed;
  const found = oldId === null ? whole(current) : (hunks.get(path) ?? []);
  return { kind: 'source', changed: { path, from, kind, base, current, hunks: found } };
};

// A file its path rules out is never opened.
const readOne = (place: Place, file: DiffedFile): Read => {
  const ruled = judgeFile(file.path, { size: 0, read: () => '' }, place.rules);
  if (!ruled.kept) return NOT_COUNTED.has(ruled.why) ? { kind: 'not-counted' } : NOT_LOOKED;
  if (!SOURCE.test(file.path) || file.isBinary) return NOT_LOOKED;
  if (file.kind !== 'deleted') return presentFile(place, file);
  return { kind: 'deleted', deleted: { path: file.path, base: blob(place.root, file.oldId) } };
};

// `root` is where the paths start, as `rootOf` gives it, and `base` a commit.
export const readSplit = (root: string, base: string, docPaths: readonly string[]): Split => {
  const { files, hunks } = readDiff(root, base);
  const generated = generatedFiles(
    root,
    files.map(({ path }) => path),
  );
  const rules: Rules = { docPaths, isGenerated: (path) => generated.has(path) };
  const read = files.map((file) => readOne({ root, rules, hunks }, file));
  const top = gitOutput(root, ['rev-parse', '--show-toplevel']).replace(/\n$/, '');
  const convert = converterFor(top, root);
  const split = read.flatMap((one): readonly SplitFile[] =>
    one.kind === 'source' ? [splitFile(one.changed, convert)] : [],
  );
  return {
    files: split.map(({ file }) => file),
    deleted: read.flatMap((one) => (one.kind === 'deleted' ? [one.deleted] : [])),
    notLooked: read.filter(({ kind }) => kind === 'not-looked').length,
    changed: files.length,
    hasUncheckedTypes: split.some(({ hasUncheckedTypes }) => hasUncheckedTypes),
  };
};
