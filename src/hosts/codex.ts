// Codex's hook message in, and its answer out.
import { fieldsOf, fileAt, parseMessage, type Answer, type Decision, type HostCall } from './call';

export const name = 'codex';

// Rust's trim removes U+0085 and the Unicode spaces; JavaScript's does not remove U+0085.
const EDGE = /^[\s\u0085]+|(?<![\s\u0085])[\s\u0085]+$/g;
// The same spaces without the line breaks: a patch can start with any number of empty lines.
const BEGIN = /^(?:(?![\n\r\u2028\u2029])[\s\u0085])*\*\*\* Begin Patch/m;
const HEADER = /^\*\*\* (Add File|Update File|Delete File|Move to):(?:[ \t](.*))?$/;
const FRAME = /^\*\*\* (Begin Patch|End Patch|End of File)\s*$/;

const pathIn = (line: string): string => {
  const bare = line.replace(EDGE, '');
  if (FRAME.test(bare)) return '';
  return (HEADER.exec(bare)?.[2] ?? '').replace(EDGE, '');
};

// Codex sends a file edit as patch text with no path field. Every path the patch
// names counts, the source of a move and its destination alike.
export const patchPaths = (text: unknown): string[] | null => {
  if (typeof text !== 'string') return null;
  const paths = text.split(/\r?\n/).map(pathIn).filter(Boolean);
  return paths.length && BEGIN.test(text) ? paths : null;
};

export const read = (raw: string): HostCall => {
  const { input, fields } = parseMessage(raw);
  const toolInput = fields['tool_input'] ?? {};
  const toolName = fields['tool_name'];
  const { hook_event_name: event, cwd, tool_use_id: id } = fields;
  const base = { event, cwd, id, toolName, toolInput, input };
  if (toolName === 'apply_patch') {
    const paths = patchPaths(fieldsOf(toolInput)['command']);
    const files = (paths ?? []).map((path) => fileAt(cwd, path));
    return { ...base, tool: 'write', paths: files, unreadable: paths === null };
  }
  if (toolName !== 'Bash') return { ...base, tool: null };
  const command = String(fieldsOf(toolInput)['command'] ?? '');
  return { ...base, tool: 'shell', command, background: false };
};

const say = (text: string): Answer => ({ text, code: 0 });

// The few phrases that name Claude Code things, in Codex's words.
export const phrase = (text: unknown): string =>
  String(text)
    .replace(/\/phaseproof:(approve|allow|install|uninstall)\b/g, 'phaseproof $1')
    .replace(/\/phaseproof:([a-z]+)\b/g, '$$phaseproof-$1')
    .replace(/Use the Read tool to look at them/g, 'Ask the owner to look at them')
    .replace(/\bthe Read tool\b/g, 'an editor')
    .replace(/the Write or Edit tool/g, 'the file tool of the session')
    .replace(/Claude was asked to stop/g, 'The agent was asked to stop');

export const answer = (decision: Decision | null | undefined): Answer => {
  if (decision?.kind === 'deny') {
    const reason = phrase(decision.reason);
    const output = { permissionDecision: 'deny', permissionDecisionReason: reason };
    return say(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...output } }));
  }
  if (decision?.kind !== 'report') return say('');
  const { notice, message } = decision;
  const systemMessage = phrase(notice);
  return say(JSON.stringify({ systemMessage, decision: 'block', reason: phrase(message) }));
};
