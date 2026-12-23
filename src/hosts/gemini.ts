// Gemini CLI's hook message in, and its answer out.
import { parseMessage, type Answer, type Decision, type HostCall } from './call';
import { phrase } from './codex';
import { neutral, say, type Tools } from './neutral';

export const name = 'gemini';

const TOOLS: Tools = {
  files: ['write_file', 'replace'],
  shells: ['run_shell_command'],
  paths: ['file_path', 'path', 'absolute_path'],
  commands: ['command'],
};

export const read = (raw: string): HostCall => {
  const { input, fields } = parseMessage(raw);
  return neutral(input, { toolName: fields['tool_name'], rawArgs: fields['tool_input'] }, TOOLS);
};

// The page does not say which wins when both an exit code and JSON are given, so only exit 2 and
// stderr are used.
export const answer = (decision: Decision | null | undefined): Answer =>
  decision?.kind === 'deny' ? say('', 2, phrase(decision.reason)) : say('');
