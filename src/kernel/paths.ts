import { isAbsolute, parse, sep } from 'node:path';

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

export const toForwardSlashes = (path: string): string => path.split(sep).join('/');
