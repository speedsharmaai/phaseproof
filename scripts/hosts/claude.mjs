export const name = 'claude';

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const AGENT_TOOLS = new Set(['Agent', 'Task']);

// Reads Claude Code's hook message into the neutral shape: a write to these paths,
// a shell command with an id, an agent start, or nothing phaseproof judges.
export function read(raw) {
  const input = JSON.parse(raw);
  const toolInput = input.tool_input ?? {};
  const base = { event: input.hook_event_name, cwd: input.cwd, id: input.tool_use_id, toolName: input.tool_name, toolInput, input };
  if (AGENT_TOOLS.has(input.tool_name)) return { ...base, tool: 'agent' };
  if (input.tool_name === 'Bash') return { ...base, tool: 'shell', command: String(toolInput.command ?? ''), background: Boolean(toolInput.run_in_background) };
  if (FILE_TOOLS.has(input.tool_name)) {
    const file = toolInput.file_path ?? toolInput.notebook_path;
    return { ...base, tool: 'write', paths: file ? [String(file)] : [] };
  }
  return { ...base, tool: null };
}

const say = (text) => ({ text, code: 0 });

// Turns phaseproof's answer back into what Claude Code expects on standard output.
export function answer(d) {
  if (!d) return say('');
  if (d.kind === 'deny') return say(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: d.reason } }));
  if (d.kind === 'context') return say(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: d.text } }));
  if (d.kind === 'update') return say(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: d.input } }));
  if (d.kind === 'report' && d.failure) return say(JSON.stringify({ systemMessage: d.notice, hookSpecificOutput: { hookEventName: 'PostToolUseFailure', additionalContext: d.message } }));
  if (d.kind === 'report') return say(JSON.stringify({ systemMessage: d.notice, decision: 'block', reason: d.message }));
  return say('');
}
