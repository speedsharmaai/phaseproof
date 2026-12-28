import { join } from 'node:path';
import { readOrDefault, sha256, toLf } from '../../kernel';
import { isOver, readFile, toProjectPath } from '../../kernel/io';
import { lockedOf } from '../parsers';
import { loadApproval } from './records';

// Hashing takes about thirty times the file's size in memory.
const MAX_LOCKED_BYTES = 16 * 1024 * 1024;

export const isTooLongToLock = (root: string, path: string): boolean =>
  isOver(join(root, path), MAX_LOCKED_BYTES);

export const lockedDigest = (root: string, path: string): string => {
  const relativePath = toProjectPath(root, path);
  if (!relativePath) return 'outside';
  if (isTooLongToLock(root, relativePath)) return 'too-large';
  const read = (): string => sha256(toLf(readFile(join(root, relativePath))));
  return readOrDefault(read, 'missing');
};

// The locked tests that are not what the approval saw.
export const changedLocked = (root: string, phase: string): string[] => {
  const locked = lockedOf(loadApproval(root, phase));
  if (!locked) return [];
  return Object.keys(locked)
    .filter((path) => locked[path] !== lockedDigest(root, path))
    .sort();
};
