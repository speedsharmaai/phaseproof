import { spawnSync, type SpawnSyncReturns } from 'node:child_process';

export const git = (root: string, args: readonly string[]): SpawnSyncReturns<string> =>
  spawnSync('git', ['--no-optional-locks', ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
    maxBuffer: 256 * 1024 * 1024,
  });

export const hasGit = (root: string): boolean => git(root, ['--version']).status === 0;

export const insideWorkTree = (root: string): boolean =>
  hasGit(root) && git(root, ['rev-parse', '--is-inside-work-tree']).stdout?.trim() === 'true';
