import { resolve } from 'node:path';

export { phrase } from './codex.mjs';

export const say = (text, code = 0, err = '') => ({ text, code, err });

// A tool's arguments arrive as an object on some tools and as a JSON string on others.
export function argsOf(value) {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return {};
    }
  }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

const firstOf = (args, keys) => keys.map((k) => args[k]).find((v) => typeof v === 'string' && v.trim());

// The neutral shape for tools with no patch text: one path per file tool, one command per shell tool.
// A file tool whose path cannot be read is marked unreadable, and the judge decides what that means.
export function neutral(input, toolName, rawArgs, { files, shells, paths, commands }) {
  const args = argsOf(rawArgs);
  const base = { event: input.hook_event_name ?? input.hookEventName, cwd: input.cwd, toolName, toolInput: args, input };
  if (shells.includes(toolName)) return { ...base, tool: 'shell', command: String(firstOf(args, commands) ?? ''), background: false };
  if (!files.includes(toolName)) return { ...base, tool: null };
  const path = firstOf(args, paths);
  return { ...base, tool: 'write', paths: path ? [resolve(input.cwd ?? '.', path)] : [], unreadable: !path };
}
