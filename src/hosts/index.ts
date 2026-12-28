import * as antigravity from './antigravity';
import type { Adapter } from './call';
import * as claude from './claude';
import * as codex from './codex';
import * as copilot from './copilot';
import * as gemini from './gemini';

export const HOSTS = { claude, codex, copilot, gemini, antigravity } as const satisfies Readonly<
  Record<string, Adapter>
>;

export const hostArg = (argv: readonly string[]): string | undefined => {
  const at = argv.indexOf('--host');
  return at === -1 ? 'claude' : argv[at + 1];
};

export { phrase } from './codex';
export { colourNotice } from './notice-colour';
export { describeViolation, ownerNotice } from './report-words';
export type { Adapter, Answer, Decision, HostCall } from './call';
export { ALLOWED, allowWhenBroken, SILENT, silentWhenBroken, type Judged } from './promise';
export { reasonFor, sentence } from './wording';
