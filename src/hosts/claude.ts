// Claude Code's hook message in, and its answer out.
import { fieldsOf, parseMessage, type Answer, type Decision, type HostCall } from './call';

export const name = 'claude';

const FILE_TOOLS: ReadonlySet<unknown> = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const AGENT_TOOLS: ReadonlySet<unknown> = new Set(['Agent', 'Task']);

export const read = (raw: string): HostCall => {
  const { input, fields } = parseMessage(raw);
  const toolInput = fields['tool_input'] ?? {};
  const given = fieldsOf(toolInput);
  const toolName = fields['tool_name'];
  const { hook_event_name: event, cwd, tool_use_id: id } = fields;
  const base = { event, cwd, id, toolName, toolInput, input };
  if (AGENT_TOOLS.has(toolName)) return { ...base, tool: 'agent' };
  if (toolName === 'Bash') {
    const command = String(given['command'] ?? '');
    return { ...base, tool: 'shell', command, background: Boolean(given['run_in_background']) };
  }
  if (!FILE_TOOLS.has(toolName)) return { ...base, tool: null };
  const file = given['file_path'] ?? given['notebook_path'];
  return { ...base, tool: 'write', paths: file ? [String(file)] : [] };
};

const say = (text: string): Answer => ({ text, code: 0 });

const beforeTool = (output: Readonly<Record<string, unknown>>): Answer =>
  say(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...output } }));

const report = ({ message, notice, failure }: Extract<Decision, { kind: 'report' }>): Answer => {
  if (!failure) {
    return say(JSON.stringify({ systemMessage: notice, decision: 'block', reason: message }));
  }
  const output = { hookEventName: 'PostToolUseFailure', additionalContext: message };
  return say(JSON.stringify({ systemMessage: notice, hookSpecificOutput: output }));
};

export const answer = (decision: Decision | null | undefined): Answer => {
  switch (decision?.kind) {
    case 'deny':
      return beforeTool({
        permissionDecision: 'deny',
        permissionDecisionReason: decision.reason,
      });
    case 'context':
      return beforeTool({ additionalContext: decision.text });
    case 'update':
      return beforeTool({ updatedInput: decision.input });
    case 'report':
      return report(decision);
    case undefined:
    default:
      return say('');
  }
};
