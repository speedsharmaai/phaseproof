// Where a path really leads, past links and the way the file system spells a name.
import { lstatSync, readdirSync, readlinkSync, realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { foldersAbove, isBelow, nfc, toForwardSlashes } from '../paths';
import { readOrDefault } from '../results';

const MAX_LINKS = 40;

const realPath = (path: string): string | null =>
  readOrDefault(() => realpathSync.native(path), null);

// The real path of the deepest part that exists, with the rest added as written. It walks down from
// the root and stops at the first part that is missing, so it asks as often as folders exist and
// not as often as the path has parts.
const onDisk = (path: string): string => {
  const full = resolve(path);
  const real = realPath(full);
  if (real !== null) return join(real);
  const above = foldersAbove(full);
  const missing = above.findIndex((folder) => realPath(folder) === null);
  const deepest = above.slice(0, missing === -1 ? above.length : missing).at(-1);
  if (deepest === undefined) return full;
  const base = realPath(deepest);
  return base === null ? full : join(base, full.slice(deepest.length));
};

const linkTarget = (path: string): string | null =>
  readOrDefault(() => {
    if (!lstatSync(path).isSymbolicLink()) return null;
    return resolve(onDisk(dirname(path)), readlinkSync(path));
  }, null);

const followLinks = (path: string, left: number): string => {
  const target = left > 0 ? linkTarget(path) : null;
  return target === null ? path : followLinks(target, left - 1);
};

// The file a write to this name would change, which may not exist yet.
export const writeTarget = (root: string, file: string): string => {
  const end = followLinks(resolve(root, file), MAX_LINKS);
  return join(onDisk(dirname(end)), basename(end));
};

// The path from the project folder with forward slashes, or null for one outside it.
export const toProjectPath = (root: string, file: string): string | null => {
  const written = relative(resolve(root), resolve(root, file));
  const found = isBelow(written) ? written : relative(onDisk(root), onDisk(resolve(root, file)));
  return isBelow(found) ? toForwardSlashes(found) : null;
};

export const linkedPath = (root: string, relativePath: string): boolean => {
  const parts = relativePath.split('/');
  for (const depth of parts.keys()) {
    const upTo = join(root, ...parts.slice(0, depth + 1));
    const isLink = readOrDefault(() => lstatSync(upTo).isSymbolicLink(), null);
    // Nothing there, so there is no link further down either.
    if (isLink !== false) return isLink === true;
  }
  return false;
};

export const exactCase = (root: string, relativePath: string): boolean => {
  const parts = relativePath.split('/');
  return parts.every((part, depth) => {
    const folder = join(root, ...parts.slice(0, depth));
    return readOrDefault(() => readdirSync(folder).some((name) => nfc(name) === nfc(part)), false);
  });
};
