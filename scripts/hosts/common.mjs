import { resolve } from 'node:path';
import { patchPaths } from './codex.mjs';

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

const strings = (values) => values.flat().filter((v) => typeof v === 'string' && v.trim());

// The neutral shape for tools with one path or one patch per call. Every key a tool may use for a path is read, and for a patch tool every patch value and every path key together,
// and a file tool with no readable path is marked unreadable, which the judge refuses on these hosts.
export function neutral(input, toolName, rawArgs, { files, patches = [], shells, paths, commands }) {
  const args = argsOf(rawArgs);
  const base = { event: input.hook_event_name ?? input.hookEventName, cwd: input.cwd, toolName, toolInput: args, input };
  const at = (p) => resolve(input.cwd ?? '.', p);
  if (shells.includes(toolName)) return { ...base, tool: 'shell', command: strings(commands.map((k) => args[k]))[0] ?? '', background: false };
  if (patches.includes(toolName)) {
    const texts = strings([rawArgs, ...Object.values(args)]);
    const found = [...texts.flatMap((t) => patchPaths(t) ?? []), ...strings(paths.map((k) => args[k]))];
    return { ...base, tool: 'write', paths: found.map(at), unreadable: !found.length || texts.some((t) => /\*\*\* Begin Patch/.test(t) && !patchPaths(t)) };
  }
  if (!files.includes(toolName)) return { ...base, tool: null };
  const found = strings(paths.map((k) => args[k]));
  return { ...base, tool: 'write', paths: found.map(at), unreadable: !found.length };
}
