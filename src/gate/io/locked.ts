// The tests named in the phase's scope, which stay as they were approved.
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, samePath } from '../../kernel';
import { linkedPath, toProjectPath } from '../../kernel/io';
import { approvalFile, lockedOf } from '../../phase';
import { currentPhase, loadApproval, lockedTests } from '../../phase/io';
import { isTestFile } from '../test-files';
import { spawnGit } from './git';

// Up to three calls, in a hook that has seconds. A git that does not answer counts as one
// that has the file, unless the file is not on disk either.
const GIT_WAIT_MS = 2000;

// 'writable': a locked test that does not exist yet, which the build writes first.
export type Lock =
  | { readonly state: 'unlocked' }
  | { readonly state: 'writable' }
  | { readonly state: 'locked'; readonly phase: string };

const listsPath = (root: string, paths: readonly string[], path: string): boolean =>
  paths.some((listed) => samePath(toProjectPath(root, listed) ?? '', path));

const realPath = (root: string, path: string): string | null => {
  const found = attempt(() => realpathSync.native(join(root, path)));
  return found.ok ? found.value : null;
};

// Another name for the same file as a locked one.
const isAlias = (root: string, locked: readonly string[], path: string): boolean => {
  const target = locked.length ? realPath(root, path) : null;
  if (!target) return false;
  return locked.some((listed) => {
    const real = realPath(root, listed);
    return real !== null && samePath(real, target);
  });
};

const git = (root: string, args: readonly string[]) =>
  spawnGit(root, ['-c', 'core.quotePath=false', ...args], { timeoutMs: GIT_WAIT_MS });

const isCommitted = (root: string, path: string): boolean => {
  const tree = git(root, ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', '.']);
  if (tree.status === 0) {
    return tree.stdout.split('\0').some((name) => name && samePath(name, path));
  }
  const inside = git(root, ['rev-parse', '--is-inside-work-tree']);
  if (inside.stdout?.trim() !== 'true') return existsSync(join(root, path));
  return git(root, ['rev-parse', '-q', '--verify', 'HEAD']).status === 0;
};

// The files the approval signed, or null without an approval. One that cannot be read may have
// signed any test the scope names.
const signedTests = (root: string, phase: string): string[] | null => {
  if (!existsSync(approvalFile(root, phase))) return null;
  const approval = loadApproval(root, phase);
  return approval ? Object.keys(lockedOf(approval) ?? {}) : lockedTests(root, phase);
};

const beforeApproval = (root: string, phase: string, path: string): Lock => {
  const isNamed = listsPath(root, lockedTests(root, phase), path);
  if (!isNamed || !isTestFile(path) || linkedPath(root, path)) return { state: 'unlocked' };
  return isCommitted(root, path) ? { state: 'unlocked' } : { state: 'writable' };
};

export const lockOn = (root: string, path: string): Lock => {
  const phase = currentPhase(root);
  if (!phase) return { state: 'unlocked' };
  const signed = signedTests(root, phase);
  if (!signed) return beforeApproval(root, phase, path);
  const isSigned = listsPath(root, signed, path) || isAlias(root, signed, path);
  return isSigned ? { state: 'locked', phase } : { state: 'unlocked' };
};
