import { neutral, phrase, say } from './common.mjs';

export const name = 'copilot';

// The runtime names, then Claude's names, which a hook declared as PreToolUse reports.
const TOOLS = {
  files: ['Write', 'Edit', 'MultiEdit'],
  careful: ['create', 'edit', 'str_replace_editor', 'apply_patch'],
  strict: ['input', 'patch', 'command', 'path', 'file_path', 'filePath', 'paths', 'file_text', 'old_str', 'new_str', 'old_string', 'new_string', 'content', 'insert_line', 'view_range'],
  shells: ['bash', 'powershell', 'Bash'],
  paths: ['path', 'file_path', 'filePath', 'paths'],
  commands: ['command'],
};

// camelCase when the hook is declared as preToolUse, snake_case when it is declared as PreToolUse.
export function read(raw) {
  const input = JSON.parse(raw);
  return neutral(input, input.toolName ?? input.tool_name, input.toolArgs ?? input.tool_input, TOOLS);
}

// Exit code 2 denies and wins over the printed answer, so both are given.
export function answer(d) {
  if (d?.kind !== 'deny') return say('');
  const reason = phrase(d.reason);
  return say(JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: reason }), 2, reason);
}
