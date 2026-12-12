import { closedReason, decide } from './lib/decide.mjs';
import { boundNote } from './lib/facts.mjs';
import { isMain } from './lib/main.mjs';
import { currentPhase, findRoot, isActive } from './lib/project.mjs';
import { roleCall } from './lib/roles.mjs';
import { snapshot } from './lib/shell.mjs';

const AGENT_TOOLS = new Set(['Agent', 'Task']);

function agentStart(root, input) {
  if (!isActive(root)) return '';
  const call = roleCall(root, input.tool_input, { phase: currentPhase(root), toolUseId: input.tool_use_id });
  return call ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: call } }) : '';
}

export function respond(raw, projectDir = process.env.CLAUDE_PROJECT_DIR) {
  try {
    const input = JSON.parse(raw);
    const root = findRoot(projectDir || input.cwd);
    if (AGENT_TOOLS.has(input.tool_name)) return agentStart(root, input);
    const d = decide({ root, toolName: input.tool_name, toolInput: input.tool_input ?? {} });
    if (d.allow) {
      if (input.tool_name === 'Bash' && isActive(root) && closedReason(root)) {
        snapshot(root, input.tool_use_id, { background: Boolean(input.tool_input?.run_in_background) });
      }
      const note = isActive(root) ? boundNote(root, input) : null;
      return note ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: note } }) : '';
    }
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: d.reason,
      },
    });
  } catch {
    return '';
  }
}

if (isMain(import.meta.url)) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) raw += chunk;
  process.stdout.write(respond(raw));
}
