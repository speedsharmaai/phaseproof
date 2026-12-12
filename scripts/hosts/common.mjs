import { resolve } from 'node:path';
import { patchPaths } from './codex.mjs';

export { phrase } from './codex.mjs';

export const say = (text, code = 0, err = '') => ({ text, code, err });

// A tool's arguments arrive as an object on some tools and as a JSON string on others. A string is parsed once;
// one that is not JSON is kept as text, since a patch tool may be handed the patch itself.
export function parseArgs(value) {
  if (typeof value !== 'string') return { args: value && typeof value === 'object' && !Array.isArray(value) ? value : {}, text: null };
  try {
    const v = JSON.parse(value);
    return { args: v && typeof v === 'object' && !Array.isArray(v) ? v : {}, text: null };
  } catch {
    return { args: {}, text: value };
  }
}

const strings = (values) => values.flat().filter((v) => typeof v === 'string' && v.trim());
// Every path a patch header names, whether or not the text has its Begin line or its newlines escaped.
const headerPaths = (t) => [...new Set([t, t.replaceAll('\\n', '\n')].flatMap((x) => patchPaths(`*** Begin Patch\n${x}`) ?? []))];

const isStrings = (v) => typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string'));

// A patch tool is read with care. Its patch is a string under `input` or `patch`, or the whole argument; every path its headers
// name and every path key are judged together. Any other key, or a value that is not a string, makes the call unreadable.
function patchCall(args, text, { paths, patchKeys }) {
  const known = [...patchKeys, ...paths];
  const odd = Object.entries(args).some(([k, v]) => !known.includes(k) || !isStrings(v));
  const patches = [...patchKeys.map((k) => args[k]), text].filter((v) => typeof v === 'string' && v.trim());
  const found = [...patches.flatMap(headerPaths), ...strings(paths.map((k) => args[k]))];
  const framed = patches.some((t) => /\*\*\* Begin Patch/.test(t) && !headerPaths(t).length);
  return { found, unreadable: odd || framed || !found.length };
}

// Any other file tool is judged by its path keys alone. What it writes (file_text, old_str, content) is never read for paths:
// it is the file's content, and a patch frame or a header line in it is just text. A key that holds an object is not understood.
function fileCall(args, { paths }) {
  const found = strings(paths.map((k) => args[k]));
  return { found, unreadable: !found.length || Object.values(args).some((v) => v && typeof v === 'object' && !isStrings(v)) };
}

// The neutral shape for tools with one path or one patch per call. A file tool with no readable path is marked unreadable,
// which the judge refuses on these hosts.
export function neutral(input, toolName, rawArgs, { files, patches = [], shells, paths, commands, patchKeys = ['input', 'patch', 'command'], careful = [] }) {
  const { args, text } = parseArgs(rawArgs);
  const base = { event: input.hook_event_name ?? input.hookEventName, cwd: input.cwd, toolName, toolInput: args, input };
  const at = (p) => resolve(input.cwd ?? '.', p);
  if (shells.includes(toolName)) return { ...base, tool: 'shell', command: strings(commands.map((k) => args[k]))[0] ?? '', background: false };
  if (patches.includes(toolName)) {
    const { found, unreadable } = patchCall(args, text, { paths, patchKeys });
    return { ...base, tool: 'write', paths: found.map(at), unreadable };
  }
  if (careful.includes(toolName)) {
    const { found, unreadable } = fileCall(args, { paths });
    return { ...base, tool: 'write', paths: found.map(at), unreadable };
  }
  if (!files.includes(toolName)) return { ...base, tool: null };
  const found = strings(paths.map((k) => args[k]));
  return { ...base, tool: 'write', paths: found.map(at), unreadable: !found.length };
}
