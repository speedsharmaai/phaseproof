// A tool call judged by the gate and answered in words.
import type { Call } from '../../gate/io';
import { closedState, judgeCall } from '../../gate/io';
import type { Judged } from '../promise';
import { ALLOWED } from '../promise';
import { reasonFor, sentence } from '../wording';

export const judge = (call: Call): Judged => {
  const verdict = judgeCall(call);
  if (verdict.allow) return ALLOWED;
  return { allow: false, reason: reasonFor(verdict.refusal, call.host ?? 'claude') };
};

const FILE_TOOLS: ReadonlySet<unknown> = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

export type ToolCall = {
  readonly root: string | null;
  readonly toolName: unknown;
  readonly toolInput?: Readonly<Record<string, unknown>>;
};

// A call as Claude Code names its tools.
export const decide = ({ root, toolName, toolInput = {} }: ToolCall): Judged => {
  if (toolName === 'Bash') return judge({ root, command: String(toolInput['command'] ?? '') });
  if (!FILE_TOOLS.has(toolName)) return ALLOWED;
  const file = toolInput['file_path'] ?? toolInput['notebook_path'];
  return judge({ root, write: file ? [String(file)] : [] });
};

// Why code is closed, for the reports and commands that say so.
export const closedReason = (root: string): string | null => {
  const closed = closedState(root);
  return closed ? sentence(closed) : null;
};
