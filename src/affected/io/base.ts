// The commit a change is compared with: the one given, else the one the approved phase started on,
// else where the branch left the default branch.
import { existsSync } from 'node:fs';
import { baseOf, spawnGit } from '../../gate/io';
import { attempt } from '../../kernel';
import { approvalFile, gateFile } from '../../phase';
import { currentPhase, findRoot, isActive, loadApproval } from '../../phase/io';
import type { Approval } from '../../phase';
import { hasScopeLines } from '../dependents';
import type { NoGit, Uncompared } from '../why';
import { gitEnv } from './git-env';

const DEFAULT_BRANCHES = [
  'refs/remotes/origin/HEAD',
  'refs/remotes/origin/main',
  'refs/remotes/origin/master',
  'refs/heads/main',
  'refs/heads/master',
];

export type Found = {
  readonly ok: true;
  readonly commit: string;
  readonly from: 'given' | 'approval' | 'branch' | 'head';
};

export type GitFailed = {
  readonly ok: false;
  readonly reason: 'git-failed';
  readonly error: unknown;
};

// `no-base` is the one the caller named, `approval-base` the approved phase's.
export type Unfound = Uncompared | GitFailed | { readonly ok: false; readonly reason: 'no-base' };

export type Base = Found | Unfound;

// The base of one approval. Nobody named it, so it is never `no-base`.
export type PhaseBase = Found | Uncompared | GitFailed;

const answer = (cwd: string, args: readonly string[]): string | null => {
  const result = spawnGit(cwd, args, { env: gitEnv() });
  return result.status === 0 ? result.stdout.trim() : null;
};

const isNotInstalled = (error: Error | undefined): boolean =>
  error !== undefined && 'code' in error && error.code === 'ENOENT';

// Why git says there is no working tree here. Anything but a plain "there is none" is thrown.
const noTreeAt = (cwd: string, said: string): NoGit => {
  const isSo = (question: string): boolean => answer(cwd, ['rev-parse', question]) === 'true';
  if (said.includes('bare repository')) return 'no-work-tree';
  if (isSo('--is-inside-git-dir') || isSo('--is-bare-repository')) return 'no-work-tree';
  if (said.includes('not a git repository')) return 'no-repository';
  throw new Error(`git failed: ${said}`);
};

// Null where git has files to compare.
const noGitAt = (cwd: string): NoGit | null => {
  const env = { ...gitEnv(), LC_ALL: 'C' };
  const result = spawnGit(cwd, ['rev-parse', '--show-toplevel'], { env });
  if (isNotInstalled(result.error)) return 'no-program';
  if (result.error || result.signal) throw result.error ?? new Error(`git: ${result.signal}`);
  return result.status === 0 ? null : noTreeAt(cwd, result.stderr);
};

export const isBelowTop = (cwd: string): boolean =>
  Boolean(answer(cwd, ['rev-parse', '--show-prefix']));

// No caller passes a name that starts with "-". `--end-of-options` would say so to git as well, but
// before 2.30 it makes every name one that is not there.
const commitQuery = (name: string): readonly string[] => [
  'rev-parse',
  '--verify',
  '--quiet',
  `${name}^{commit}`,
];

const commitOf = (cwd: string, name: string): string | null => answer(cwd, commitQuery(name));

// Null only where git says there is no such commit, which it does with exit 1. A commit it cannot
// read is thrown, or it would pass for one that is gone.
const commitThere = (cwd: string, name: string): string | null => {
  const result = spawnGit(cwd, commitQuery(name), { env: gitEnv() });
  if (result.status === 0) return result.stdout.trim();
  if (result.status === 1) return null;
  throw result.error ?? new Error(`git failed: ${result.stderr || result.signal}`);
};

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

// Whether HEAD~1 can be compared with, and why not.
export const lastCommitAt = (cwd: string): 'there' | 'shallow' | 'only' => {
  if (commitOf(cwd, 'HEAD~1')) return 'there';
  return answer(cwd, ['rev-parse', '--is-shallow-repository']) === 'true' ? 'shallow' : 'only';
};

const approvedAt = (cwd: string, approval: unknown): PhaseBase => {
  const base = baseOf(approval);
  const commit = typeof base === 'string' && !base.startsWith('-') ? commitThere(cwd, base) : null;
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

type Head = { readonly head: string } | Uncompared;

const headOf = (cwd: string): Head => {
  const cause = noGitAt(cwd);
  if (cause !== null) return { ok: false, reason: 'no-git', cause };
  const head = commitThere(cwd, 'HEAD');
  return head === null ? { ok: false, reason: 'no-commit' } : { head };
};

const orFailed = <Read>(find: () => Read): Read | GitFailed => {
  const found = attempt(find);
  return found.ok ? found.value : { ok: false, reason: 'git-failed', error: found.error };
};

// The base of one approval, whether or not its phase has passed its gate.
export const findPhaseBase = (cwd: string, approval: Approval): PhaseBase =>
  orFailed(() => {
    const found = headOf(cwd);
    return 'head' in found ? approvedAt(cwd, approval) : found;
  });

const baseFrom = (cwd: string, given: string | null): Base => {
  const found = headOf(cwd);
  if (!('head' in found)) return found;
  const { head } = found;
  if (given !== null) return namedBy(cwd, given);
  const approval = openApproval(rootOf(cwd));
  return approval ? approvedAt(cwd, approval) : leftAt(cwd, head);
};

export const findBase = (cwd: string, given: string | null): Base =>
  orFailed(() => baseFrom(cwd, given));
