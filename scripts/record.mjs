import { appendFileSync, existsSync, mkdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/main.mjs';
import { HOST_CONFIG, activeEntries, mergeHooks, missingDirs, originOf, problemWith, recordGroups, recordState, removeOne } from './lib/install.mjs';
import { ensureLine, findRoot, ppPath, readText, sha256, writeJson } from './lib/project.mjs';

const MAX_TEXT = 40;
const ARGS = ['toolArgs', 'tool_input', 'args'];
const MAX_LINE = 2000;
const messagesFile = (root) => ppPath(root, 'cache', 'host-messages.jsonl');
const stateFile = (root) => ppPath(root, 'cache', 'record.json');

// Keys, tool names, numbers and booleans stay. A string longer than MAX_TEXT, at any depth, becomes its length:
// file contents, patches, commands, paths and anything that looks like a secret. Short values stay, so the file is still read before it is pasted.
export function trim(value) {
  if (typeof value === 'string') return value.length > MAX_TEXT ? `[${value.length} characters]` : value;
  if (Array.isArray(value)) return value.map(trim);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.slice(0, 80), trim(v)]));
  return value;
}

// A tool's arguments can arrive as a JSON string. The field that holds them is parsed once, so its keys survive,
// and nothing inside it is parsed: a string value that looks like JSON is just a long string.
function openArguments(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return message;
  const open = (holder) => {
    if (!holder || typeof holder !== 'object') return holder;
    const next = { ...holder };
    for (const key of ARGS) {
      if (typeof next[key] !== 'string') continue;
      try {
        const parsed = JSON.parse(next[key]);
        if (parsed && typeof parsed === 'object') next[key] = parsed;
      } catch {}
    }
    return next;
  };
  const top = open(message);
  return top.toolCall ? { ...top, toolCall: open(top.toolCall) } : top;
}

export function recordLine(host, raw, at = new Date().toISOString()) {
  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    message = { unparsed: `[${String(raw).length} characters]` };
  }
  let line;
  try {
    line = JSON.stringify({ at, host, message: trim(openArguments(message)) });
  } catch {
    line = '';
  }
  if (line && line.length <= MAX_LINE) return line;
  const object = message && typeof message === 'object' ? message : {};
  const tool = [object.toolName, object.tool_name, object.toolCall?.name].find((n) => typeof n === 'string');
  const keys = Object.keys(object).slice(0, 20).map((k) => k.slice(0, 40));
  return JSON.stringify({ at, host, message: { trimmed: `[${line.length} characters]`, ...(tool ? { tool: tool.slice(0, 80) } : {}), keys } });
}

export function startRecord(root, host, { out = () => {}, pluginRoot } = {}) {
  const spec = HOST_CONFIG[host];
  if (!spec) throw new Error(`usage: phaseproof hosts --record <${Object.keys(HOST_CONFIG).join('|')}> [--stop]`);
  if (existsSync(stateFile(root))) throw new Error(`a recording is already running (${recordState(root)?.host}). Stop it first: phaseproof hosts --record ${recordState(root)?.host} --stop`);
  const why = problemWith(root, spec.path);
  if (why) throw new Error(`${spec.path} ${why}, so nothing was written. Fix that path, then run it again`);
  const before = readText(join(root, spec.path));
  const origin = originOf(root, spec.path, before, spec);
  const groups = recordGroups(host, pluginRoot);
  const text = mergeHooks(before, groups, spec.path, spec);
  const dirs = missingDirs(root, spec.path);
  for (const d of dirs) mkdirSync(join(root, d));
  writeFileSync(join(root, spec.path), text);
  ensureLine(ppPath(root, '.gitignore'), 'cache/');
  writeJson(stateFile(root), { host, startedAt: new Date().toISOString(), dirs, entry: { path: spec.path, kind: 'hooks', ...origin, groups, at: spec.at, after: sha256(text) } });
  out(`recording ${host}: ${spec.path} now logs every tool call to .phaseproof/cache/host-messages.jsonl and allows all of them.\nBefore each line is written, every string value longer than ${MAX_TEXT} characters (file contents, patches, commands, paths) is replaced by its length. Tool names, key names, numbers and values up to ${MAX_TEXT} characters are kept, so read the file before you paste it.\nStart ${host} in this folder (it may ask you to trust the new hook), do a short session that writes a file and runs a command, then run: phaseproof hosts --record ${host} --stop`);
}

export function stopRecord(root, host, { out = () => {} } = {}) {
  const state = recordState(root);
  if (!state || state.host !== host) throw new Error(`no recording of ${host} is running`);
  const note = removeOne(root, state.entry, activeEntries(root, state.entry.path, 'record'));
  for (const d of [...(state.dirs ?? [])].reverse()) {
    try {
      rmdirSync(join(root, d));
    } catch {}
  }
  rmSync(stateFile(root), { force: true });
  const text = readText(messagesFile(root)) ?? '';
  const count = text ? text.split('\n').filter(Boolean).length : 0;
  out(`recording stopped${note ? ` (${note})` : ''}. ${count} message${count === 1 ? '' : 's'} saved in .phaseproof/cache/host-messages.jsonl, which git ignores. Open it, check it, and paste it into an issue ("My tool's hook messages").`);
}

if (isMain(import.meta.url)) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const at = process.argv.indexOf('--host');
    const host = at === -1 ? 'unknown' : process.argv[at + 1];
    let cwd = process.cwd();
    try {
      cwd = JSON.parse(raw).cwd ?? cwd;
    } catch {}
    const root = findRoot(cwd);
    if (!existsSync(ppPath(root, 'state.json'))) process.exit(0);
    mkdirSync(ppPath(root, 'cache'), { recursive: true });
    appendFileSync(messagesFile(root), `${recordLine(host, raw)}\n`);
  } catch {}
}
