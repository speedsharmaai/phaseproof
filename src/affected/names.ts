// The names one changed file gives.
import { posix } from 'node:path';
import { codeLines } from './comments';
import { hasLongLine, judgeFile, MAX_BYTES, type Content, type Rules } from './left-out';
import { isName, wordsIn } from './words';

export type Kind = 'new' | 'changed' | 'moved' | 'deleted';

export type Edit = {
  readonly kind: Kind;
  readonly path: string;
  // Where a moved file was.
  readonly from: string | null;
  readonly isBinary: boolean;
  readonly added: readonly string[];
  readonly removed: readonly string[];
};

export type Change = {
  readonly kind: Kind;
  readonly path: string;
  readonly from: string | null;
  readonly names: ReadonlySet<string>;
};

const contentOf = (lines: readonly string[]): Content => {
  const text = lines.join('\n');
  return { size: Buffer.byteLength(text), read: () => text };
};

const wordsOfLines = (lines: readonly string[], path: string): readonly string[] =>
  codeLines(lines, path).flatMap(wordsIn);

// Held to the limits of a file: one huge line takes minutes to normalise.
const removedLines = (edit: Edit): readonly string[] => {
  const { size, read } = contentOf(edit.removed);
  return size > MAX_BYTES || hasLongLine(read() ?? '') ? [] : edit.removed;
};

const fromLines = (edit: Edit, content: Content, rules: Rules): readonly string[] => {
  const now = judgeFile(edit.path, content, rules);
  if (!now.kept) return [];
  // Every line of a new file is an added one, and git prints none for an untracked file.
  if (edit.kind === 'new') return wordsOfLines(now.text.split('\n'), edit.path);
  return [
    ...wordsOfLines(edit.added, edit.path),
    ...wordsOfLines(removedLines(edit), edit.from ?? edit.path),
  ];
};

// An index file is imported by the name of its folder.
const importName = (path: string): string => {
  const { name, dir } = posix.parse(path);
  return wordsIn(name).some(isName) ? name : posix.basename(dir);
};

// What other files may still import it by.
const fromOldName = (edit: Edit, content: Content, rules: Rules): readonly string[] => {
  if (edit.kind !== 'moved' && edit.kind !== 'deleted') return [];
  const old = edit.from ?? edit.path;
  return judgeFile(old, content, rules).kept ? wordsIn(importName(old)) : [];
};

// `current` is the file as it is now, and null when there is none to read.
export const nameChange = (edit: Edit, current: Content | null, rules: Rules): Change => {
  const { kind, path, from } = edit;
  const content = kind === 'deleted' ? contentOf(edit.removed) : current;
  const isReadable = content !== null && !edit.isBinary;
  const words = isReadable
    ? [...fromLines(edit, content, rules), ...fromOldName(edit, content, rules)]
    : [];
  return { kind, path, from, names: new Set(words.filter(isName)) };
};

export const allNames = (changes: readonly Change[]): ReadonlySet<string> =>
  new Set(changes.flatMap((change) => [...change.names]));
