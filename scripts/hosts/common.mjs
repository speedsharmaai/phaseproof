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
const deepStrings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(deepStrings) : []);

// Every path a patch header names, whether or not the text has its Begin line or its newlines escaped.
const headerPaths = (t) => [...new Set([t, t.replaceAll('\\n', '\n')].flatMap((x) => patchPaths(`*** Begin Patch\n${x}`) ?? []))];

// A file or patch tool read with care: only the keys the tool is known to use are accepted, a path key and a patch header
// anywhere in any string are all judged together, and anything else makes the call unreadable, which the judge refuses.
function cautious(args, text, { paths, strict }) {
  const texts = [...deepStrings(args), ...(text ? [text] : [])];
  const odd = Object.entries(args).some(([k, v]) => !strict.includes(k) || (v && typeof v === 'object' && !(Array.isArray(v) && v.every((x) => typeof x === 'string'))));
  const found = [...texts.flatMap(headerPaths), ...strings(paths.map((k) => args[k]))];
  const framed = texts.some((t) => /\*\*\* Begin Patch/.test(t) && !headerPaths(t).length);
  return { found, unreadable: odd || framed || !found.length };
}

// The neutral shape for tools with one path or one patch per call. Every key a tool may use for a path is read, and a file
// tool with no readable path is marked unreadable, which the judge refuses on these hosts.
export function neutral(input, toolName, rawArgs, { files, careful = [], shells, paths, commands, strict }) {
  const { args, text } = parseArgs(rawArgs);
  const base = { event: input.hook_event_name ?? input.hookEventName, cwd: input.cwd, toolName, toolInput: args, input };
  const at = (p) => resolve(input.cwd ?? '.', p);
  if (shells.includes(toolName)) return { ...base, tool: 'shell', command: strings(commands.map((k) => args[k]))[0] ?? '', background: false };
  if (careful.includes(toolName)) {
    const { found, unreadable } = cautious(args, text, { paths, strict });
    return { ...base, tool: 'write', paths: found.map(at), unreadable };
  }
  if (!files.includes(toolName)) return { ...base, tool: null };
  const found = strings(paths.map((k) => args[k]));
  return { ...base, tool: 'write', paths: found.map(at), unreadable: !found.length };
}
