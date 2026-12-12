import { neutral, phrase, say } from './common.mjs';

export const name = 'copilot';

// The runtime names, then Claude's names, which a hook declared as PreToolUse reports.
const TOOLS = {
  files: ['Write', 'Edit', 'MultiEdit'],
  careful: ['create', 'edit', 'str_replace_editor'],
  patches: ['apply_patch'],
  shells: ['bash', 'powershell', 'Bash'],
  paths: ['path', 'file_path', 'filePath', 'paths'],
  commands: ['command'],
};

// The editor's own commands: `view` reads and writes nothing, the others write, and any other word is not understood.
const EDITOR_WRITES = ['create', 'str_replace', 'insert', 'undo_edit'];

// camelCase when the hook is declared as preToolUse, snake_case when it is declared as PreToolUse.
export function read(raw) {
  const input = JSON.parse(raw);
  const call = neutral(input, input.toolName ?? input.tool_name, input.toolArgs ?? input.tool_input, TOOLS);
  const command = call.toolName === 'str_replace_editor' ? call.toolInput.command : undefined;
  if (command === 'view') return { ...call, tool: null };
  return command === undefined || EDITOR_WRITES.includes(command) ? call : { ...call, unreadable: true };
}

// Exit code 2 denies and wins over the printed answer, so both are given.
export function answer(d) {
  if (d?.kind !== 'deny') return say('');
  const reason = phrase(d.reason);
  return say(JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: reason }), 2, reason);
}
