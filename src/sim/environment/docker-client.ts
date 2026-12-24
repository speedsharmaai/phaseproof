// What a docker call answers, and the words for one that could not be made.
export class DockerError extends Error {}

export type CutReason = 'timeout' | 'too-large';

export type DockerResult = {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  // Set when the program was stopped before it ended by itself.
  readonly cut?: CutReason;
};

export type RunOptions = {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly maxBytes?: number;
};

// Stands in for the docker program in the tests.
export type FakeDocker = {
  readonly sync: (args: readonly string[]) => DockerResult;
  readonly run: (
    args: readonly string[],
    options: RunOptions,
  ) => DockerResult | Promise<DockerResult>;
};

export const tail = (text: unknown, lines = 20): string =>
  String(text).trim().split('\n').slice(-lines).join('\n');
