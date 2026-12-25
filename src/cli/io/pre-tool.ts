import { allowWhenBroken, ALLOWED, HOSTS, SILENT, silentWhenBroken } from '../../hosts/index.ts';
import { closedReason, judge } from '../../hosts/io/index.ts';
import { boundNote } from '../../reviews/io/index.ts';
import { currentPhase, findRoot, isActive } from '../../lib/project.mjs';
import { roleCall } from '../../lib/roles.mjs';
import { snapshot } from '../../gate/io/index.ts';

function agentStart(root, call) {
  if (!isActive(root)) return null;
  const updated = roleCall(root, call.toolInput, { phase: currentPhase(root), toolUseId: call.id });
  return updated ? { kind: 'update', input: updated } : null;
}

// Hosts whose after-hook reports a shell command that wrote closed code. The other hosts have no such report in this release.
const REPORTED = new Set(['claude', 'codex']);
// Hosts whose message may carry no cwd; they are judged in the folder the hook runs in. Claude Code and Codex are read as before.
const FROM_FOLDER = new Set(['copilot', 'gemini', 'antigravity']);
function gateAnswer(root, host, call) {
  if (call.tool === 'write') return judge({ root, host, write: call.paths, unreadable: call.unreadable, tool: call.toolName });
  return call.tool === 'shell' ? judge({ root, host, command: call.command }) : ALLOWED;
}

function answerCall(adapter, raw, projectDir, host) {
  const call = adapter.read(raw);
  const root = findRoot((host === 'claude' ? projectDir || process.env.CLAUDE_PROJECT_DIR : projectDir) || call.cwd || (FROM_FOLDER.has(host) ? process.cwd() : undefined));
  if (call.tool === 'agent') return adapter.answer(agentStart(root, call));
  const d = allowWhenBroken(() => gateAnswer(root, host, call));
  if (!d.allow) return adapter.answer({ kind: 'deny', reason: d.reason });
  if (REPORTED.has(host) && (call.tool === 'shell' || (call.tool === 'write' && host === 'codex')) && isActive(root) && closedReason(root)) snapshot(root, call.id, { background: call.background });
  const note = host === 'claude' && isActive(root) ? boundNote(root, call.input) : null;
  return adapter.answer(note ? { kind: 'context', text: note } : null);
}

export function run(raw, projectDir = undefined, host = 'claude') {
  const adapter = HOSTS[host];
  if (!adapter) return SILENT;
  return silentWhenBroken(() => answerCall(adapter, raw, projectDir, host));
}

export const respond = (raw, projectDir, host) => run(raw, projectDir, host).text;
