import { isAbsolute, sep } from 'node:path';

export const nfc = (text: string): string => text.normalize('NFC');

// How file systems that ignore case compare two names.
export const foldName = (name: string): string => nfc(name).toUpperCase().toLowerCase();

export const samePath = (first: string, second: string): boolean =>
  foldName(first) === foldName(second);

export const isBelow = (relativePath: string): boolean =>
  Boolean(relativePath) && !relativePath.startsWith('..') && !isAbsolute(relativePath);

export const toForwardSlashes = (path: string): string => path.split(sep).join('/');
