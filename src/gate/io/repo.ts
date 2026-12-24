// The questions the shell report asks git. Answers are bytes, since file content comes back too.
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { loadConfig, simZone } from '../../phase/io';
import { blobHashes } from '../blobs';
import { nulList, statusPaths } from '../git-output';
import { codePaths, type Repo } from '../snapshot';

const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;

const git = (cwd: string, args: readonly string[], input?: Buffer): SpawnSyncReturns<Buffer> =>
  spawnSync('git', ['--no-optional-locks', '--literal-pathspecs', ...args], {
    cwd,
    input,
    encoding: 'buffer',
    maxBuffer: MAX_OUTPUT_BYTES,
  });

const text = (result: SpawnSyncReturns<Buffer>): string => result.stdout.toString('utf8');

export const gitPath = (root: string): string | null => {
  const result = git(root, ['rev-parse', '--git-path', 'phaseproof']);
  return result.status === 0 ? text(result).trim() : null;
};

export const readRepo = (root: string): Repo | null => {
  const result = git(root, ['rev-parse', '--show-toplevel', '--show-prefix']);
  if (result.status !== 0) return null;
  const [top = '', prefix = ''] = text(result).split('\n');
  const head = git(root, ['rev-parse', '-q', '--verify', 'HEAD']);
  return { top, prefix, head: head.status === 0 ? text(head).trim() : null };
};

// The code files that differ from the last commit, without those the simulation may still write.
export const changedPaths = (
  root: string,
  repo: Repo,
  docPaths: readonly unknown[],
): string[] | null => {
  const args = ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.'];
  const result = git(root, args);
  if (result.status !== 0) return null;
  const paths = codePaths(repo, docPaths, statusPaths(text(result)));
  return paths.filter((path) => simZone(root, path) !== 'open');
};

export const dirtyCodeFiles = (root: string): string[] | null => {
  const repo = readRepo(root);
  return repo ? changedPaths(root, repo, loadConfig(root).docPaths) : null;
};

const emptyTree = (root: string): string | null => {
  const result = git(root, ['hash-object', '-t', 'tree', '--stdin'], Buffer.alloc(0));
  return result.status === 0 ? text(result).trim() : null;
};

// The code that differs between the commit the command started on and the one it left.
export const committedCode = (
  root: string,
  repo: Repo,
  { docPaths, from }: { readonly docPaths: readonly unknown[]; readonly from: unknown },
): string[] => {
  if (!repo.head) return [];
  // As the record has it: one that is empty, 0 or false names no commit to compare with.
  const base = from ?? emptyTree(root);
  if (!base) return [];
  const args = ['diff', '--name-only', '--no-renames', '-z', String(base), repo.head];
  const result = git(repo.top, args);
  return result.status === 0 ? codePaths(repo, docPaths, nulList(text(result))) : [];
};

export const headHashes = (repo: Repo, paths: readonly unknown[]): Map<unknown, string> => {
  if (!repo.head || !paths.length) return new Map();
  const names = paths.map((path) => `${repo.head}:${repo.prefix}${String(path)}`);
  const result = git(repo.top, ['cat-file', '--batch'], Buffer.from(`${names.join('\n')}\n`));
  return result.status === 0 ? blobHashes(result.stdout, paths) : new Map();
};
