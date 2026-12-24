// The Copilot CLI's hook message in, and its answer out.
import { fieldsOf, parseMessage, type Answer, type Decision, type HostCall } from './call';
import { phrase } from './codex';
import { neutral, say, type Tools } from './neutral';

export const name = 'copilot';

// The runtime names, then Claude's names, which a hook declared as PreToolUse reports.
const TOOLS: Tools = {
  files: ['Write', 'Edit', 'MultiEdit'],
  careful: ['create', 'edit', 'str_replace_editor'],
  patches: ['apply_patch'],
  shells: ['bash', 'powershell', 'Bash'],
  paths: ['path', 'file_path', 'filePath', 'paths'],
  commands: ['command'],
};

// The editor's own commands: `view` reads and writes nothing, the others write, and any other
// word is not understood.
const EDITOR_WRITES: ReadonlySet<unknown> = new Set([
  'create',
  'str_replace',
  'insert',
  'undo_edit',
]);

// camelCase when the hook is declared as preToolUse, snake_case when it is declared as PreToolUse.
export const read = (raw: string): HostCall => {
  const { input, fields } = parseMessage(raw);
  const toolName = fields['toolName'] ?? fields['tool_name'];
  const rawArgs = fields['toolArgs'] ?? fields['tool_input'];
  const call = neutral(input, { toolName, rawArgs }, TOOLS);
  const isEditor = call.toolName === 'str_replace_editor';
  const command = isEditor ? fieldsOf(call.toolInput)['command'] : undefined;
  if (command === 'view') return { ...call, tool: null };
  if (command === undefined || EDITOR_WRITES.has(command)) return call;
  return call.tool === 'write' ? { ...call, unreadable: true } : call;
};

// Exit code 2 denies and wins over the printed answer, so both are given.
export const answer = (decision: Decision | null | undefined): Answer => {
  if (decision?.kind !== 'deny') return say('');
  const reason = phrase(decision.reason);
  const output = { permissionDecision: 'deny', permissionDecisionReason: reason };
  return say(JSON.stringify(output), 2, reason);
};
