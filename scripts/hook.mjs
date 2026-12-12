import { HOSTS, hostArg } from './hosts/index.mjs';
import { closedReason, judge } from './lib/decide.mjs';
import { boundNote } from './lib/facts.mjs';
import { isMain } from './lib/main.mjs';
import { currentPhase, findRoot, isActive } from './lib/project.mjs';
import { roleCall } from './lib/roles.mjs';
import { snapshot } from './lib/shell.mjs';

function agentStart(root, call) {
  if (!isActive(root)) return null;
  const updated = roleCall(root, call.toolInput, { phase: currentPhase(root), toolUseId: call.id });
  return updated ? { kind: 'update', input: updated } : null;
}

export function respond(raw, projectDir = undefined, host = 'claude') {
  const adapter = HOSTS[host];
  if (!adapter) return '';
  try {
    const call = adapter.read(raw);
    const root = findRoot((host === 'claude' ? projectDir || process.env.CLAUDE_PROJECT_DIR : projectDir) || call.cwd);
    if (call.tool === 'agent') return adapter.answer(agentStart(root, call)).text;
    let d = { allow: true };
    try {
      if (call.tool === 'write') d = judge({ root, host, write: call.paths, unreadable: call.unreadable });
      else if (call.tool === 'shell') d = judge({ root, host, command: call.command });
    } catch {
      d = { allow: true };
    }
    if (!d.allow) return adapter.answer({ kind: 'deny', reason: d.reason }).text;
    if ((call.tool === 'shell' || (call.tool === 'write' && host === 'codex')) && isActive(root) && closedReason(root)) snapshot(root, call.id, { background: call.background });
    const note = host === 'claude' && isActive(root) ? boundNote(root, call.input) : null;
    return adapter.answer(note ? { kind: 'context', text: note } : null).text;
  } catch {
    return '';
  }
}

if (isMain(import.meta.url)) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) raw += chunk;
  process.stdout.write(respond(raw, undefined, hostArg(process.argv.slice(2))));
}
