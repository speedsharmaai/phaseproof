import { argsOf, neutral, phrase, say } from './common.mjs';

export const name = 'copilot';

const TOOLS = { files: ['create', 'edit', 'str_replace_editor', 'apply_patch'], shells: ['bash', 'powershell'], paths: ['path', 'file_path', 'filePath'], commands: ['command'] };

// camelCase when the hook is declared as preToolUse, snake_case when it is declared as PreToolUse.
export function read(raw) {
  const input = JSON.parse(raw);
  return neutral(input, input.toolName ?? input.tool_name, argsOf(input.toolArgs ?? input.tool_input), TOOLS);
}

// Exit code 2 denies and wins over the printed answer, so both are given.
export function answer(d) {
  if (d?.kind !== 'deny') return say('');
  const reason = phrase(d.reason);
  return say(JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: reason }), 2, reason);
}
