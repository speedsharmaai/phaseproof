// The commit a change is compared with: the one given, else the one the approved phase started on,
// else where the branch left the default branch.
import { existsSync } from 'node:fs';
import { baseOf, spawnGit } from '../../gate/io';
import { approvalFile, gateFile } from '../../phase';
import { currentPhase, findRoot, isActive, loadApproval } from '../../phase/io';
import type { Approval } from '../../phase';
import { hasScopeLines } from '../dependents';
import { gitEnv } from './git-env';

const DEFAULT_BRANCHES = [
  'refs/remotes/origin/HEAD',
  'refs/remotes/origin/main',
  'refs/remotes/origin/master',
  'refs/heads/main',
  'refs/heads/master',
];

export type Base =
  | {
      readonly ok: true;
      readonly commit: string;
      readonly from: 'given' | 'approval' | 'branch' | 'head';
    }
  | {
      readonly ok: false;
      // `no-base` is the one the caller named, `approval-base` the approved phase's.
      readonly reason: 'no-git' | 'no-commit' | 'no-base' | 'approval-base';
    };

const answer = (cwd: string, args: readonly string[]): string | null => {
  const result = spawnGit(cwd, args, { env: gitEnv() });
  return result.status === 0 ? result.stdout.trim() : null;
};

const commitOf = (cwd: string, name: string): string | null =>
  answer(cwd, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${name}^{commit}`]);

const topOf = (cwd: string): string | null => answer(cwd, ['rev-parse', '--show-toplevel']);

// The folder of the project phaseproof tracks, or the top of the repository without one. A
// project above the repository is not this repository's.
export const rootOf = (cwd: string): string => {
  const project = findRoot(cwd);
  const top = topOf(cwd);
  if (top === null) return isActive(project) ? project : cwd;
  return isActive(project) && topOf(project) === top ? project : top;
};

// The approval of the phase being built: not one whose gate has passed.
const openApproval = (root: string): Approval | null => {
  const phase = currentPhase(root);
  if (!phase || existsSync(gateFile(root, phase)) || !existsSync(approvalFile(root, phase))) {
    return null;
  }
  return loadApproval(root, phase);
};

const approvedAt = (cwd: string, approval: unknown): Base => {
  const base = baseOf(approval);
  const commit = typeof base === 'string' && !base.startsWith('-') ? commitOf(cwd, base) : null;
  return commit ? { ok: true, commit, from: 'approval' } : { ok: false, reason: 'approval-base' };
};

// The approval of the phase being built, when its scope has **Touches:** or **Used by:**.
export const approvalWithLines = (cwd: string): Approval | null => {
  const approval = openApproval(rootOf(cwd));
  return approval && hasScopeLines(approval) ? approval : null;
};

// Where the branch left the default branch, and HEAD when there is none or no shared history.
const leftAt = (cwd: string, head: string): Base => {
  const branch = DEFAULT_BRANCHES.map((ref) => commitOf(cwd, ref)).find((commit) => commit);
  const commit = branch ? answer(cwd, ['merge-base', branch, head]) : null;
  return commit ? { ok: true, commit, from: 'branch' } : { ok: true, commit: head, from: 'head' };
};

const namedBy = (cwd: string, given: string): Base => {
  const commit = given.startsWith('-') ? null : commitOf(cwd, given);
  return commit ? { ok: true, commit, from: 'given' } : { ok: false, reason: 'no-base' };
};

type Head = { readonly head: string } | Extract<Base, { ok: false }>;

const headOf = (cwd: string): Head => {
  if (topOf(cwd) === null) return { ok: false, reason: 'no-git' };
  const head = commitOf(cwd, 'HEAD');
  return head === null ? { ok: false, reason: 'no-commit' } : { head };
};

// The base of one approval, whether or not its phase has passed its gate.
export const findPhaseBase = (cwd: string, approval: Approval): Base => {
  const found = headOf(cwd);
  return 'head' in found ? approvedAt(cwd, approval) : found;
};

export const findBase = (cwd: string, given: string | null): Base => {
  const found = headOf(cwd);
  if (!('head' in found)) return found;
  const { head } = found;
  if (given !== null) return namedBy(cwd, given);
  const approval = openApproval(rootOf(cwd));
  return approval ? approvedAt(cwd, approval) : leftAt(cwd, head);
};
