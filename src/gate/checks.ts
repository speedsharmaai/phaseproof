// What one run of a check command is recorded as.
export const CHECK_TIMEOUT_MS = 10 * 60 * 1000;

const SHOWN_LINES = 20;

export type CheckResult = {
  readonly cmd: string;
  readonly code: number;
  readonly ms: number;
  readonly tail: string;
};

export const outputTail = (output: string, failure: string | undefined): string => {
  const lines = output.trimEnd().split(/\r?\n/).slice(-SHOWN_LINES);
  return [...lines, ...(failure === undefined ? [] : [`phaseproof: ${failure}`])].join('\n').trim();
};

export const allPassed = (results: readonly { readonly code?: unknown }[]): boolean =>
  results.length > 0 && results.every((result) => result.code === 0);
