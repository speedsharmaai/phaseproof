import { accessSync, constants, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ppPath, readJson, readText, sha256, writeJson } from './project.mjs';

export const hostsFile = (root) => ppPath(root, 'approvals', 'hosts.json');
export const PLUGIN_ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const HOST_NAMES = ['codex'];

const NO_SKILL = new Set(['approve', 'allow', 'install', 'uninstall']);
const BEGIN = '<!-- phaseproof:begin -->';
const END = '<!-- phaseproof:end -->';

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : isObject(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));

export function readHosts(root) {
  const text = readText(hostsFile(root));
  if (text === null) return { hosts: {}, damaged: existsSync(hostsFile(root)) };
  const raw = readJson(hostsFile(root), null);
  return isObject(raw) && isObject(raw.hosts) ? { hosts: raw.hosts, damaged: false } : { hosts: {}, damaged: true };
}

export const installedHosts = (root) => Object.keys(readHosts(root).hosts);

export function hostsOther(root) {
  const { hosts, damaged } = readHosts(root);
  return damaged || Object.keys(hosts).length > 0;
}

const entriesOf = (record) => (Array.isArray(record?.files) ? record.files.filter((f) => isObject(f) && typeof f.path === 'string') : []);

export function hookConfigFiles(root) {
  return Object.values(readHosts(root).hosts).flatMap((h) => entriesOf(h).filter((f) => f.kind === 'hooks').map((f) => f.path));
}

function hookCommand(file) {
  return `node ${JSON.stringify(join(PLUGIN_ROOT, 'scripts', file))} --host codex`;
}

export function codexGroups() {
  return {
    PreToolUse: { matcher: 'apply_patch|Bash', hooks: [{ type: 'command', command: hookCommand('hook.mjs'), timeout: 30, statusMessage: 'phaseproof is checking this call' }] },
    PostToolUse: { matcher: 'apply_patch|Bash', hooks: [{ type: 'command', command: hookCommand('post.mjs'), timeout: 60 }] },
  };
}

const hasGroup = (list, group) => Array.isArray(list) && list.some((g) => canonical(g) === canonical(group));

export function hostProblems(root) {
  const out = [];
  const { hosts, damaged } = readHosts(root);
  if (damaged) out.push(`${ppPath(root, 'approvals', 'hosts.json').slice(root.length + 1)} cannot be read, so the installed hosts are not known. The owner restores it from git, or runs phaseproof uninstall codex and install codex again`);
  for (const [name, record] of Object.entries(hosts)) {
    for (const f of entriesOf(record).filter((e) => e.kind === 'hooks')) {
      const config = readJson(join(root, f.path), null);
      if (!config) {
        out.push(`${f.path} is missing or cannot be read, so the ${name} hook is not in place. The owner runs phaseproof uninstall ${name}, then install ${name}`);
        continue;
      }
      for (const [event, group] of Object.entries(f.groups ?? {})) {
        if (!hasGroup(config.hooks?.[event], group)) out.push(`${f.path}: phaseproof's ${event} entry was removed or changed, so the ${name} hook is not in place. The owner runs phaseproof uninstall ${name}, then install ${name}`);
      }
    }
  }
  return out;
}

function agentsSection() {
  return [
    BEGIN,
    '## phaseproof',
    '',
    'This project is held to a plan by phaseproof. Code files stay closed until the owner approves the phase; a hook refuses the write.',
    '',
    '- When a write is refused, `phaseproof status` shows what the phase is waiting on. Skills: $phaseproof-phase, $phaseproof-build, $phaseproof-quick, $phaseproof-status, $phaseproof-doctor.',
    '- Reviews are fetched by the script: run `phaseproof review docs` or `phaseproof review code`. Never write a file in `.phaseproof/reviews/`.',
    '- Only the owner approves, by typing `phaseproof approve NN` in their own terminal. Do not run it, and do not edit `.codex/hooks.json`.',
    END,
  ].join('\n');
}

export function codexSkill(source, templates) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replace(/\r\n?/g, '\n'));
  if (!m) return null;
  const field = (k) => new RegExp(`^${k}:\\s*(.*)$`, 'm').exec(m[1])?.[1].trim();
  const name = field('name');
  const description = field('description')?.replace(/\/phaseproof:(approve|allow)\b/g, 'phaseproof $1').replace(/\/phaseproof:([a-z]+)\b/g, '$$phaseproof-$1');
  if (!name || !description) return null;
  const body = m[2]
    .replace(/^!`[^`\n]*`[ \t]*$/gm, '')
    .replaceAll('node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs"', 'phaseproof')
    .replaceAll('${CLAUDE_PLUGIN_ROOT}/templates/', `${templates}/`)
    .replace(/Save its reply verbatim to `\.phaseproof\/reviews\/phase-NN-(docs|code)\.md`(?: with the Write tool[^.]*)?\./g, (_, kind) => `Run \`phaseproof review ${kind}\`; the script fetches the reply and saves it, and you never write a file in \`.phaseproof/reviews/\`.`)
    .replaceAll(' without `--outside-only`', '')
    .replaceAll(' --outside-only', '')
    .replace(/\/phaseproof:(approve|allow)\b/g, 'phaseproof $1')
    .replace(/\/phaseproof:([a-z]+)\b/g, '$$phaseproof-$1')
    .replace(/`phaseproof:([a-z-]+)`/g, 'the $1 role')
    .replace(/\bphaseproof:([a-z-]+)\b/g, 'the $1 role')
    .replaceAll(' right after the Claude review is saved', '')
    .replaceAll(' (or `review code` when the first entry names a provider)', '')
    .replaceAll(' (or `review docs` when the first entry names a provider)', '')
    .replace(/from the Claude reviewer or a required outside reviewer/g, 'from the reviewer or a required outside reviewer')
    .replaceAll('Send the ', 'Hand the ');
  const note = [
    '',
    'This skill was written for a tool with separate agents. Here there are none: where it says to send an agent or a role, do that work in this session. The docs review and the code review are never yours: run `phaseproof review docs` or `phaseproof review code`, and read what it prints. `phaseproof approve`, `allow`, `install` and `uninstall` are typed by the owner in their own terminal; ask for them and wait.',
    '',
  ].join('\n');
  return { name: `phaseproof-${name}`, text: `---\nname: phaseproof-${name}\ndescription: ${description}\n---\n${note}${body}` };
}

export function codexSkills(pluginRoot = PLUGIN_ROOT) {
  const dir = join(pluginRoot, 'skills');
  return readdirSync(dir)
    .filter((n) => !NO_SKILL.has(n))
    .sort()
    .map((n) => codexSkill(readText(join(dir, n, 'SKILL.md')) ?? '', join(pluginRoot, 'templates')))
    .filter(Boolean);
}

const reason = (e) => ({ EACCES: 'is read-only for this user', EPERM: 'is read-only for this user', EROFS: 'is on a read-only disk', EISDIR: 'is a folder where a file should be', ENOTDIR: 'has a file where a folder should be' })[e.code] ?? `cannot be used (${e.code ?? e.message})`;

function problemWith(root, rel) {
  const parts = rel.split('/');
  let at = root;
  for (let i = 0; i < parts.length; i++) {
    at = join(at, parts[i]);
    let st;
    try {
      st = lstatSync(at);
    } catch (e) {
      if (e.code !== 'ENOENT') return reason(e);
      return writableDir(dirname(at)) ?? null;
    }
    if (st.isSymbolicLink()) return `${parts.slice(0, i + 1).join('/')} is a link`;
    if (i < parts.length - 1 && !st.isDirectory()) return `${parts.slice(0, i + 1).join('/')} is a file where a folder should be`;
    if (i === parts.length - 1) {
      if (!st.isFile()) return 'is a folder where a file should be';
      try {
        accessSync(at, constants.W_OK);
      } catch (e) {
        return reason(e);
      }
    }
  }
  return null;
}

function writableDir(dir) {
  for (let d = dir; ; d = dirname(d)) {
    try {
      accessSync(d, constants.W_OK | constants.X_OK);
      return statSync(d).isDirectory() ? null : 'has a file where a folder should be';
    } catch (e) {
      if (e.code !== 'ENOENT' || dirname(d) === d) return reason(e);
    }
  }
}

const missingDirs = (root, rel) => {
  const out = [];
  const parts = rel.split('/').slice(0, -1);
  for (let i = 1; i <= parts.length; i++) {
    const sub = parts.slice(0, i).join('/');
    if (!existsSync(join(root, sub))) out.push(sub);
  }
  return out;
};

function mergeHooks(before, groups, file) {
  let config = {};
  if (before !== null) {
    try {
      config = JSON.parse(before);
    } catch {
      throw new Error(`${file} is not valid JSON, so nothing was written. Fix or move it, then run install again`);
    }
    if (!isObject(config) || (config.hooks !== undefined && !isObject(config.hooks))) throw new Error(`${file} does not have the shape {"hooks": {...}}, so nothing was written. Fix or move it, then run install again`);
  }
  const hooks = { ...(config.hooks ?? {}) };
  for (const [event, group] of Object.entries(groups)) {
    if (hooks[event] !== undefined && !Array.isArray(hooks[event])) throw new Error(`${file}: "${event}" is not a list, so nothing was written. Fix or move the file, then run install again`);
    hooks[event] = [...(hooks[event] ?? []), group];
  }
  return `${JSON.stringify({ ...config, hooks }, null, 2)}\n`;
}

export function planCodex(root, pluginRoot = PLUGIN_ROOT) {
  const files = [{ path: '.codex/hooks.json', what: "phaseproof's PreToolUse and PostToolUse entries (existing hooks stay)" }, ...codexSkills(pluginRoot).map((s) => ({ path: `.agents/skills/${s.name}/SKILL.md`, what: 'a Codex skill', skill: s })), { path: 'AGENTS.md', what: 'a short section between phaseproof markers' }];
  for (const f of files) {
    const why = problemWith(root, f.path);
    if (why) throw new Error(`${f.path} ${why}, so nothing was written. Fix that path, then run install again`);
  }
  for (const f of files.filter((e) => e.skill)) {
    const now = readText(join(root, f.path));
    if (now !== null && now !== f.skill.text) throw new Error(`${f.path} already exists and is not phaseproof's, so nothing was written. Move it, then run install again`);
  }
  return files;
}

export function installCodex(root, { out = () => {}, pluginRoot = PLUGIN_ROOT } = {}) {
  const known = readHosts(root);
  if (known.damaged) throw new Error('.phaseproof/approvals/hosts.json cannot be read. Restore it from git, or delete it and run install again');
  if (known.hosts.codex) {
    const problems = hostProblems(root);
    if (problems.length) throw new Error(`codex is installed but ${problems[0]}`);
    out('codex is already installed here. Nothing was written.');
    return;
  }
  const files = planCodex(root, pluginRoot);
  out(`phaseproof will write ${files.length} files in this project:\n${files.map((f) => `  ${f.path}  ${f.what}`).join('\n')}\nIt writes nothing in your home folder.`);
  const groups = codexGroups();
  const written = [];
  const dirs = [];
  const record = { installedAt: new Date().toISOString(), plugin: pluginRoot, files: [] };
  const undo = () => {
    for (const w of written.reverse()) {
      if (w.before === null) rmSync(join(root, w.path), { force: true });
      else writeFileSync(join(root, w.path), w.before);
    }
    for (const d of dirs.reverse()) {
      try {
        rmdirSync(join(root, d));
      } catch {}
    }
  };
  try {
    for (const f of files) {
      const abs = join(root, f.path);
      const before = readText(abs);
      let text;
      let entry;
      if (f.path === '.codex/hooks.json') {
        text = mergeHooks(before, groups, f.path);
        entry = { kind: 'hooks', existed: before !== null, before, groups, part: sha256(canonical(groups)) };
      } else if (f.skill) {
        text = f.skill.text;
        entry = { kind: 'skill', existed: false };
      } else {
        const section = agentsSection();
        const prefix = before === null || before === '' ? '' : `${before.endsWith('\n') ? '' : '\n'}\n`;
        text = `${before ?? ''}${prefix}${section}\n`;
        entry = { kind: 'section', existed: before !== null, prefix, section, part: sha256(section) };
      }
      for (const d of missingDirs(root, f.path)) {
        mkdirSync(join(root, d));
        dirs.push(d);
      }
      writeFileSync(abs, text);
      written.push({ path: f.path, before });
      record.files.push({ path: f.path, ...entry, after: sha256(text) });
    }
    record.dirs = dirs;
    writeJson(hostsFile(root), { hosts: { ...known.hosts, codex: record } });
  } catch (e) {
    undo();
    throw new Error(`${e.message}. Everything written so far was put back`);
  }
  out('codex installed.');
}

function removeGroups(config, groups) {
  const hooks = { ...(config.hooks ?? {}) };
  for (const [event, group] of Object.entries(groups ?? {})) {
    if (!Array.isArray(hooks[event])) continue;
    hooks[event] = hooks[event].filter((g) => canonical(g) !== canonical(group));
    if (!hooks[event].length) delete hooks[event];
  }
  const next = { ...config, hooks };
  if (!Object.keys(hooks).length) delete next.hooks;
  return next;
}

function removeOne(root, f) {
  const abs = join(root, f.path);
  const now = readText(abs);
  if (now === null) return `${f.path} was already gone`;
  const unchanged = sha256(now) === f.after;
  if (f.kind === 'skill') {
    if (!unchanged) return `${f.path} was edited, so it was left in place`;
    rmSync(abs);
    return null;
  }
  if (f.kind === 'hooks') {
    if (unchanged) {
      if (f.existed) writeFileSync(abs, f.before);
      else rmSync(abs);
      return null;
    }
    const config = readJson(abs, null);
    if (!isObject(config)) return `${f.path} cannot be read as JSON, so phaseproof's entries were left in place`;
    const next = removeGroups(config, f.groups);
    if (!f.existed && !Object.keys(next).length) rmSync(abs);
    else writeFileSync(abs, `${JSON.stringify(next, null, 2)}\n`);
    return `${f.path} was edited since install; phaseproof's entries were taken out and the rest was kept`;
  }
  const whole = `${f.prefix}${f.section}\n`;
  const at = now.lastIndexOf(whole);
  if (at === -1) return `${f.path}: phaseproof's section was edited or removed, so nothing was changed there`;
  const rest = now.slice(0, at) + now.slice(at + whole.length);
  if (!f.existed && !rest.trim()) rmSync(abs);
  else writeFileSync(abs, rest);
  return unchanged ? null : `${f.path} was edited since install; phaseproof's section was taken out and the rest was kept`;
}

export function uninstallCodex(root, { out = () => {} } = {}) {
  const { hosts, damaged } = readHosts(root);
  if (damaged) throw new Error('.phaseproof/approvals/hosts.json cannot be read, so the files install wrote are not known. Restore it from git');
  const record = hosts.codex;
  if (!record) throw new Error('codex is not installed in this project');
  const notes = [];
  for (const f of entriesOf(record)) {
    const note = removeOne(root, f);
    if (note) notes.push(note);
  }
  for (const d of [...(Array.isArray(record.dirs) ? record.dirs : [])].reverse()) {
    try {
      rmdirSync(join(root, d));
    } catch {}
  }
  const { codex: _gone, ...rest } = hosts;
  if (Object.keys(rest).length) writeJson(hostsFile(root), { hosts: rest });
  else rmSync(hostsFile(root), { force: true });
  out(`codex uninstalled.${notes.length ? `\n${notes.join('\n')}` : ''}`);
}
