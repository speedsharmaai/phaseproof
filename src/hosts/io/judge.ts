// A tool call judged by the gate and answered in words.
import type { Verdict } from '../../gate';
import { closedState, judgeCall, type Call } from '../../gate/io';
import { withinTime } from '../../kernel/io';
import { ALLOWED, type Judged } from '../promise';
import { reasonFor, sentence } from '../wording';

// The shortest time a tool gives the hook is ten seconds. After that the call goes through.
const JUDGE_MS = 7000;
const TOO_LONG: Verdict = { allow: false, refusal: { kind: 'too-long', facts: {} } };

export const judge = (call: Call): Judged => {
  const verdict = withinTime(JUDGE_MS, () => judgeCall(call), TOO_LONG);
  if (verdict.allow) return ALLOWED;
  return { allow: false, reason: reasonFor(verdict.refusal, call.host ?? 'claude') };
};

// Less than a call gets, because the hook still has to list the project's files after it.
const CLOSED_MS = 3000;

const closedWords = (root: string): string | null => {
  const closed = closedState(root);
  return closed ? sentence(closed) : null;
};

// Why code is closed, for the reports and commands that say so.
export const closedReason = (root: string): string | null =>
  withinTime(CLOSED_MS, () => closedWords(root), 'it took too long to tell whether code is open.');
