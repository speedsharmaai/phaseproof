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

// Hosts whose after-hook reports a shell command that wrote closed code. The other hosts have no such report in this release.
const REPORTED = new Set(['claude', 'codex']);
// Hosts whose message may carry no cwd; they are judged in the folder the hook runs in. Claude Code and Codex are read as before.
const FROM_FOLDER = new Set(['copilot', 'gemini', 'antigravity']);
const NOTHING = { text: '', code: 0, err: '' };

export function run(raw, projectDir = undefined, host = 'claude') {
  const adapter = HOSTS[host];
  if (!adapter) return NOTHING;
  try {
    const call = adapter.read(raw);
    const root = findRoot((host === 'claude' ? projectDir || process.env.CLAUDE_PROJECT_DIR : projectDir) || call.cwd || (FROM_FOLDER.has(host) ? process.cwd() : undefined));
    if (call.tool === 'agent') return adapter.answer(agentStart(root, call));
    let d = { allow: true };
    try {
      if (call.tool === 'write') d = judge({ root, host, write: call.paths, unreadable: call.unreadable, tool: call.toolName });
      else if (call.tool === 'shell') d = judge({ root, host, command: call.command });
    } catch {
      d = { allow: true };
    }
    if (!d.allow) return adapter.answer({ kind: 'deny', reason: d.reason });
    if (REPORTED.has(host) && (call.tool === 'shell' || (call.tool === 'write' && host === 'codex')) && isActive(root) && closedReason(root)) snapshot(root, call.id, { background: call.background });
    const note = host === 'claude' && isActive(root) ? boundNote(root, call.input) : null;
    return adapter.answer(note ? { kind: 'context', text: note } : null);
  } catch {
    return NOTHING;
  }
}

export const respond = (raw, projectDir, host) => run(raw, projectDir, host).text;

if (isMain(import.meta.url)) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) raw += chunk;
  const { text, code, err } = run(raw, undefined, hostArg(process.argv.slice(2)));
  process.stdout.write(text);
  if (err) process.stderr.write(err);
  process.exitCode = code;
}
