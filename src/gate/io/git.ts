// Git, asked for its full answer. `readGit` in kernel/ trims it and keeps a small buffer.
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';

// A cloned repository can hold a folder that is a git directory of its own. Git would obey the
// settings in there, and some of them start a program.
const NO_PLANTED_REPOSITORY = ['-c', 'safe.bareRepository=explicit'] as const;

const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;
export const GIT_TIMEOUT_MS = 20_000;

export type GitCall = {
  readonly input?: string;
  readonly timeoutMs?: number;
  readonly env?: NodeJS.ProcessEnv;
};

export const spawnGit = (
  cwd: string,
  args: readonly string[],
  { input, timeoutMs = GIT_TIMEOUT_MS, env }: GitCall = {},
): SpawnSyncReturns<string> =>
  spawnSync('git', ['--no-optional-locks', ...NO_PLANTED_REPOSITORY, ...args], {
    cwd,
    input,
    env,
    encoding: 'utf8',
    maxBuffer: MAX_OUTPUT_BYTES,
    timeout: timeoutMs,
  });

// Paths are taken as written, and printed as they are.
export const LITERAL = ['--literal-pathspecs', '-c', 'core.quotePath=false'] as const;
