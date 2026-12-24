// A tool call judged by the gate and answered in words.
import { closedState, judgeCall, type Call } from '../../gate/io';
import { ALLOWED, type Judged } from '../promise';
import { reasonFor, sentence } from '../wording';

export const judge = (call: Call): Judged => {
  const verdict = judgeCall(call);
  if (verdict.allow) return ALLOWED;
  return { allow: false, reason: reasonFor(verdict.refusal, call.host ?? 'claude') };
};

// Why code is closed, for the reports and commands that say so.
export const closedReason = (root: string): string | null => {
  const closed = closedState(root);
  return closed ? sentence(closed) : null;
};
