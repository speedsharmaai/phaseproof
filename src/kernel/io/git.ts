import { spawnSync } from 'node:child_process';

const GIT_TIMEOUT_MS = 20_000;

// What git printed, or null when it failed or is not there.
export const readGit = (cwd: string, args: readonly string[]): string | null => {
  const result = spawnSync('git', [...args], { cwd, encoding: 'utf8', timeout: GIT_TIMEOUT_MS });
  return result.status === 0 ? result.stdout.trim() : null;
};

export const gitHead = (root: string): string | null => readGit(root, ['rev-parse', 'HEAD']);
