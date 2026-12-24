import { isAbsolute, parse, sep } from 'node:path';
import { attempt } from './results';

export const nfc = (text: string): string => text.normalize('NFC');

// How file systems that ignore case compare two names.
export const foldName = (name: string): string => nfc(name).toUpperCase().toLowerCase();

export const samePath = (first: string, second: string): boolean =>
  foldName(first) === foldName(second);

export const isBelow = (relativePath: string): boolean =>
  Boolean(relativePath) && !relativePath.startsWith('..') && !isAbsolute(relativePath);

const SEPARATORS = new RegExp(sep === '/' ? '/' : '\\\\', 'g');

// The folders above a resolved path, the root first. A list, so that a path of any length can be
// walked: it may be text from a document.
export const foldersAbove = (full: string): readonly string[] => {
  const { root } = parse(full);
  if (full === root) return [];
  const cuts = [...full.slice(root.length).matchAll(SEPARATORS)];
  return [root, ...cuts.map(({ index }) => full.slice(0, root.length + index))];
};

// After one of these nothing below can resolve. Any other failure says nothing about what is below:
// on Windows a share root may refuse to be opened while the folders in it resolve.
// ERR_INVALID_ARG_VALUE is Node's answer to a path with a NUL in it.
const ENDS: readonly string[] = [
  'ENOENT',
  'ENOTDIR',
  'ELOOP',
  'ENAMETOOLONG',
  'ERR_INVALID_ARG_VALUE',
];

const endsTheWalk = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && ENDS.includes(String(error.code));

export type Resolved = { readonly folder: string; readonly real: string };

// The deepest of the folders, listed from the root down, that `realOf` can resolve.
export const deepestResolved = (
  folders: readonly string[],
  realOf: (folder: string) => string,
): Resolved | null => {
  const found: Resolved[] = [];
  for (const folder of folders) {
    const result = attempt(() => realOf(folder));
    if (result.ok) found.push({ folder, real: result.value });
    else if (endsTheWalk(result.error)) break;
  }
  return found.at(-1) ?? null;
};

export const toForwardSlashes = (path: string): string => path.split(sep).join('/');
