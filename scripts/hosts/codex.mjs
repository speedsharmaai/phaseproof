import { resolve } from 'node:path';

export const name = 'codex';

// Rust's trim removes U+0085 and the Unicode spaces; JavaScript's does not remove U+0085.
const EDGE = /^[\s\u0085]+|[\s\u0085]+$/g;
const HEADER = /^\*\*\* (Add File|Update File|Delete File|Move to):(?:[ \t](.*))?$/;
const FRAME = /^\*\*\* (Begin Patch|End Patch|End of File)\s*$/;

// Codex sends a file edit as patch text with no path field. Every path the patch
// names counts, the source of a move and its destination alike.
export function patchPaths(text) {
  if (typeof text !== 'string') return null;
  const paths = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(EDGE, '');
    if (FRAME.test(line)) continue;
    const m = HEADER.exec(line);
    if (!m) continue;
    const path = (m[2] ?? '').replace(EDGE, '');
    if (path) paths.push(path);
  }
  return paths.length && /^[\s\u0085]*\*\*\* Begin Patch/m.test(text) ? paths : null;
}

export function read(raw) {
  const input = JSON.parse(raw);
  const toolInput = input.tool_input ?? {};
  const base = { event: input.hook_event_name, cwd: input.cwd, id: input.tool_use_id, toolName: input.tool_name, toolInput, input };
  if (input.tool_name === 'apply_patch') {
    const paths = patchPaths(toolInput.command);
    return { ...base, tool: 'write', paths: (paths ?? []).map((p) => resolve(input.cwd ?? '.', p)), unreadable: paths === null };
  }
  if (input.tool_name === 'Bash') return { ...base, tool: 'shell', command: String(toolInput.command ?? ''), background: false };
  return { ...base, tool: null };
}

const say = (text) => ({ text, code: 0 });

// The few phrases that name Claude Code things, in Codex's words.
export const phrase = (text) =>
  String(text)
    .replace(/\/phaseproof:(approve|allow|install|uninstall)\b/g, 'phaseproof $1')
    .replace(/\/phaseproof:([a-z]+)\b/g, '$$phaseproof-$1')
    .replace(/Use the Read tool to look at them/g, 'Ask the owner to look at them')
    .replace(/\bthe Read tool\b/g, 'an editor')
    .replace(/the Write or Edit tool/g, 'the file tool of the session')
    .replace(/Claude was asked to stop/g, 'The agent was asked to stop');

export function answer(d) {
  if (!d) return say('');
  if (d.kind === 'deny') return say(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: phrase(d.reason) } }));
  if (d.kind === 'report') return say(JSON.stringify({ systemMessage: phrase(d.notice), decision: 'block', reason: phrase(d.message) }));
  return say('');
}
