// The files a browser container wrote: all of it was written by code the agent wrote.
import { createHash, type Hash } from 'node:crypto';
import {
  closeSync,
  constants,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  rmSync,
  writeSync,
  type Stats,
} from 'node:fs';
import { join } from 'node:path';
import { attempt } from '../../../kernel';
import { EVIDENCE_LIMITS, EvidenceError } from '../../browser/evidence';

const CHUNK = 1024 * 1024;

// The bytes of an open file, one buffer at a time.
function* chunks(file: number): Generator<Buffer> {
  const buffer = Buffer.alloc(CHUNK);
  for (;;) {
    const read = readSync(file, buffer, 0, buffer.length, null);
    if (read <= 0) return;
    yield buffer.subarray(0, read);
  }
}

const feed = (hash: Hash, file: number): void => {
  for (const chunk of chunks(file)) hash.update(chunk);
};

export const hashFile = (path: string): string => {
  const hash = createHash('sha256');
  const file = openSync(path, 'r');
  try {
    feed(hash, file);
  } finally {
    closeSync(file);
  }
  return hash.digest('hex');
};

export type Copied = { readonly size: number; readonly sha256: string };

const writeTo = (to: string, source: number): Copied => {
  const hash = createHash('sha256');
  const target = openSync(to, 'wx');
  try {
    const sizes = Array.from(chunks(source), (chunk) => {
      hash.update(chunk);
      writeSync(target, chunk, 0, chunk.length);
      return chunk.length;
    });
    const size = sizes.reduce((total, each) => total + each, 0);
    return { size, sha256: hash.digest('hex') };
  } finally {
    closeSync(target);
  }
};

// One read of the bytes: they are hashed and written from the same buffer, and the size is what was
// written, so a file swapped after the copy is not vouched for. A symbolic link at the source is
// refused where the system can (O_NOFOLLOW).
export const copyHashed = (from: string, to: string): Copied => {
  const source = openSync(from, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    rmSync(to, { force: true });
    return writeTo(to, source);
  } finally {
    closeSync(source);
  }
};

export type Found = { readonly path: string; readonly size: number };

type Folder = readonly [string, number];

const statOf = (path: string): Stats | null => {
  const read = attempt(() => lstatSync(path));
  return read.ok ? read.value : null;
};

// What one name in a folder is: a file to list, a folder still to read, or nothing to follow.
type Listing =
  | { readonly kind: 'file'; readonly file: Found }
  | { readonly kind: 'folder'; readonly folder: Folder }
  | { readonly kind: 'skipped' };

const entryAt = (root: string, path: string, depth: number): Listing => {
  const stats = statOf(join(root, path));
  if (!stats || stats.isSymbolicLink()) return { kind: 'skipped' };
  if (stats.isDirectory() && depth < EVIDENCE_LIMITS.depth) {
    return { kind: 'folder', folder: [path, depth + 1] };
  }
  if (!stats.isFile()) return { kind: 'skipped' };
  return { kind: 'file', file: { path, size: stats.size } };
};

const byPath = (a: Found, b: Found): number => {
  if (a.path === b.path) return 0;
  return a.path < b.path ? -1 : 1;
};

// A folder that cannot be read holds nothing.
const namesIn = (folder: string): readonly string[] => {
  const read = attempt(() => readdirSync(folder).sort());
  return read.ok ? read.value : [];
};

// The regular files under a folder: no symbolic link is followed or listed, and the walk has a
// depth and a count limit.
export const walk = (root: string): readonly Found[] => {
  const found: Found[] = [];
  const todo: Folder[] = [['', 0]];
  while (todo.length) {
    const [folder, depth] = todo.pop() ?? ['', 0];
    for (const name of namesIn(join(root, folder))) {
      if (found.length >= EVIDENCE_LIMITS.entries) {
        throw new EvidenceError(`the browser left more than ${EVIDENCE_LIMITS.entries} files`);
      }
      const entry = entryAt(root, folder ? `${folder}/${name}` : name, depth);
      if (entry.kind === 'folder') todo.push(entry.folder);
      if (entry.kind === 'file') found.push(entry.file);
    }
  }
  return [...found].sort(byPath);
};
