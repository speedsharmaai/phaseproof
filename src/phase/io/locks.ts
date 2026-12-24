import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readOrDefault, sha256, toLf } from '../../kernel';
import { toProjectPath } from '../../kernel/io';
import { lockedOf } from '../parsers';
import { loadApproval } from './records';

export const lockedDigest = (root: string, path: string): string => {
  const relativePath = toProjectPath(root, path);
  if (!relativePath) return 'outside';
  const read = (): string => sha256(toLf(readFileSync(join(root, relativePath), 'utf8')));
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
