// The tests named in the phase's scope, which stay as they were approved.
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, samePath } from '../../kernel';
import { linkedPath, readJson, toProjectPath } from '../../kernel/io';
import { approvalFile } from '../../phase';
import { currentPhase, lockedTests } from '../../phase/io';
import { isTestFile } from '../test-files';
import { spawnGit } from './git';

// Up to three calls, in a hook that has seconds. Without an answer the file counts as committed.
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

// The files the approval signed, or null without an approval.
const signedTests = (root: string, phase: string): string[] | null => {
  const approval = readJson(approvalFile(root, phase), null);
  if (!approval) return null;
  const locked = typeof approval === 'object' && 'locked' in approval ? approval.locked : null;
  return locked && typeof locked === 'object' ? Object.keys(locked) : [];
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
