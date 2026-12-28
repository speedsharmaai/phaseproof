// The hook before a tool runs: may this write or command happen, and what should the agent know.
import { isRecord } from '../../kernel';
import {
  ALLOWED,
  allowWhenBroken,
  SILENT,
  silentWhenBroken,
  type Adapter,
  type Answer,
  type Decision,
  type HostCall,
  type Judged,
} from '../../hosts';
import { closedReason, judge } from '../../hosts/io';
import { snapshot } from '../../gate/io';
import { currentPhase, findRoot, isActive, roleCall } from '../../phase/io';
import { boundNote } from '../../reviews/io';
import { adapterFor } from '../adapter';

// Hosts whose after-hook reports a shell command that wrote closed code. The other hosts have no
// such report in this release.
const REPORTED = new Set(['claude', 'codex']);
// Hosts whose message may carry no cwd; they are judged in the folder the hook runs in. Claude Code
// and Codex are read as before.
const FROM_FOLDER = new Set(['copilot', 'gemini', 'antigravity']);

type Asked = { readonly call: HostCall; readonly host: string; readonly root: string };

const agentStart = ({ call, root }: Asked): Decision | null => {
  if (!isActive(root)) return null;
  const input = isRecord(call.toolInput) ? call.toolInput : null;
  const updated = roleCall(root, input, { phase: currentPhase(root), toolUseId: call.id });
  return updated ? { kind: 'update', input: updated } : null;
};

const gateAnswer = ({ call, host, root }: Asked): Judged => {
  if (call.tool === 'write') {
    const { paths, unreadable, toolName: tool } = call;
    return judge({ root, host, write: paths, unreadable, tool });
  }
  return call.tool === 'shell' ? judge({ root, host, command: call.command }) : ALLOWED;
};

const isReported = ({ call, host }: Asked): boolean =>
  REPORTED.has(host) && (call.tool === 'shell' || (call.tool === 'write' && host === 'codex'));

// What happens beside an allowed call: the record the after-hook compares with, and the facts.
const allowedNote = (asked: Asked): Decision | null => {
  const { call, host, root } = asked;
  if (isReported(asked) && isActive(root) && closedReason(root)) {
    snapshot(root, call.id, { background: call.tool === 'shell' && call.background });
  }
  const note = host === 'claude' && isActive(root) ? boundNote(root, call.input) : null;
  return note ? { kind: 'context', text: note } : null;
};

type Message = { readonly raw: string; readonly projectDir: string | undefined };

const folderFrom = (call: HostCall, host: string, projectDir: string | undefined): unknown => {
  const known = host === 'claude' ? projectDir || process.env['CLAUDE_PROJECT_DIR'] : projectDir;
  return known || call.cwd || (FROM_FOLDER.has(host) ? process.cwd() : undefined);
};

// With no folder at all nothing is judged; a cwd that is not text is a message nobody can act on.
const rootOf = (from: unknown): string => {
  if (from === undefined) return '';
  if (typeof from !== 'string') throw new TypeError('not a folder');
  return findRoot(from);
};

const answerCall = (adapter: Adapter, host: string, { raw, projectDir }: Message): Answer => {
  const call = adapter.read(raw);
  const asked = { call, host, root: rootOf(folderFrom(call, host, projectDir)) };
  if (call.tool === 'agent') return adapter.answer(agentStart(asked));
  const judged = allowWhenBroken(() => gateAnswer(asked));
  if (!judged.allow) return adapter.answer({ kind: 'deny', reason: judged.reason });
  return adapter.answer(allowedNote(asked));
};

export const run = (raw: string, projectDir?: string, host = 'claude'): Answer => {
  const adapter = adapterFor(host);
  if (!adapter) return SILENT;
  return silentWhenBroken(() => answerCall(adapter, host, { raw, projectDir }));
};

export const respond = (raw: string, projectDir?: string, host?: string): string =>
  run(raw, projectDir, host).text;
