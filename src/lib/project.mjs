import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { loadRoles, signedRoles } from './roles.mjs';

export const DIR = '.phaseproof';

export const CONFIG_KEYS = Object.freeze({ checks: 'checks', docPaths: 'docPaths', roles: 'roles', providers: 'providers' });
export const SCOPE_LINES = Object.freeze({
  goal: 'Goal',
  doneWhen: 'Done when',
  lockedTests: 'Locked tests',
  removesTests: 'Removes tests',
  gateRuns: 'Gate runs',
  budget: 'Budget',
  proof: 'Proof',
  changesBehaviour: 'Changes behaviour',
});

export const DEFAULT_CONFIG = {
  [CONFIG_KEYS.checks]: [],
  [CONFIG_KEYS.docPaths]: ['docs/', 'phases/', 'design/'],
};

export function padPhase(id) {
  const n = String(id ?? '').trim().replace(/^phase-/, '');
  if (!/^\d{1,3}$/.test(n)) throw new Error(`not a phase number: ${id}`);
  return n.padStart(2, '0');
}

export const ppPath = (root, ...parts) => join(root, DIR, ...parts);

function onDisk(path) {
  const rest = [];
  for (let cur = resolve(path); ; cur = dirname(cur)) {
    try {
      return join(realpathSync.native(cur), ...rest.reverse());
    } catch {
      if (dirname(cur) === cur) return resolve(path);
      rest.push(basename(cur));
    }
  }
}

const inside = (rel) => Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel);

export function writeTarget(root, file) {
  let abs = resolve(root, file);
  for (let hop = 0; hop < 40; hop++) {
    try {
      if (!lstatSync(abs).isSymbolicLink()) break;
      abs = resolve(onDisk(dirname(abs)), readlinkSync(abs));
    } catch {
      break;
    }
  }
  return join(onDisk(dirname(abs)), basename(abs));
}

export function toProjectPath(root, file) {
  let rel = relative(resolve(root), resolve(root, file));
  if (!inside(rel)) rel = relative(onDisk(root), onDisk(resolve(root, file)));
  return inside(rel) ? rel.split(sep).join('/') : null;
}

const nfc = (s) => s.normalize('NFC');
export const fold = (s) => nfc(s).toUpperCase().toLowerCase();
export const samePath = (a, b) => fold(a) === fold(b);

const stateDirName = (segment) => {
  const name = fold(segment).split(':')[0].replace(/[. ]+$/, '');
  return name === DIR || /^phasep~\d+$/.test(name);
};
export const inStateDir = (rel) => stateDirName(rel.split('/')[0]);

export function linkedPath(root, rel) {
  const parts = rel.split('/');
  for (let i = 1; i <= parts.length; i++) {
    try {
      if (lstatSync(join(root, ...parts.slice(0, i))).isSymbolicLink()) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function exactCase(root, rel) {
  const parts = rel.split('/');
  for (let i = 0; i < parts.length; i++) {
    try {
      if (!readdirSync(join(root, ...parts.slice(0, i))).some((name) => nfc(name) === nfc(parts[i]))) return false;
    } catch {
      return false;
    }
  }
  return true;
}
export const isActive = (root) => Boolean(root) && existsSync(ppPath(root, 'state.json'));

export function findRoot(start) {
  if (!start) return start;
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (isActive(dir)) return dir;
    if (dirname(dir) === dir) return start;
  }
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function ensureLine(file, line) {
  try {
    if (!lstatSync(file).isFile()) return;
  } catch (e) {
    if (e.code !== 'ENOENT') return;
  }
  const text = readText(file) ?? '';
  if (text.split(/\r?\n/).some((l) => l.trim() === line)) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`);
}

export function writeJson(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

export function readText(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

const strings = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

export function loadConfig(root) {
  const raw = readJson(ppPath(root, 'config.json'), {});
  const config = { ...DEFAULT_CONFIG, ...(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) };
  return { ...config, checks: strings(config.checks) ? config.checks : [], docPaths: strings(config.docPaths) ? config.docPaths : DEFAULT_CONFIG.docPaths };
}
export const loadState = (root) => readJson(ppPath(root, 'state.json'), null);

export function currentPhase(root) {
  const phase = loadState(root)?.phase;
  return typeof phase === 'string' && /^\d{1,3}$/.test(phase) ? phase : null;
}

const isDir = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

export function phaseDirs(root, phase) {
  const base = join(root, 'phases');
  if (!isDir(base)) return [];
  return readdirSync(base)
    .sort()
    .filter((n) => n === `phase-${phase}` || n.startsWith(`phase-${phase}-`))
    .map((n) => join(base, n))
    .filter(isDir);
}

export function phaseDir(root, phase) {
  return phaseDirs(root, phase)[0] ?? null;
}

export function visibleText(md) {
  let text = md.replace(/\r/g, '').replace(/```[\s\S]*?(```|$)/g, '');
  let before;
  do {
    before = text;
    text = text.replace(/<!--[\s\S]*?(-->|$)/g, '');
  } while (text !== before);
  return text;
}

const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;
const cleanPath = (v) =>
  v
    .trim()
    .replace(/^`|`$/g, '')
    .replace(/\s+\(.*\)$/, '')
    .replace(/^`|`$/g, '')
    .replace(/^\.\//, '')
    .trim();

export function scopeList(text, name) {
  const out = [];
  const lines = visibleText(text ?? '').split('\n');
  const head = new RegExp(`^\\*\\*${name}:\\*\\*[ \\t]*(.*)$`);
  for (let i = 0; i < lines.length; i++) {
    const m = head.exec(lines[i]);
    if (!m) continue;
    out.push(...m[1].split(','));
    if (m[1].trim()) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    for (; j < lines.length && BULLET.test(lines[j]); j++) out.push(lines[j].replace(BULLET, ''));
  }
  return out.map(cleanPath).filter((v) => v && v.toLowerCase() !== 'none');
}

export function scopeCommands(text, name) {
  const out = [];
  const lines = visibleText(text ?? '').split('\n');
  const head = new RegExp(`^\\*\\*${name}:\\*\\*[ \\t]*(.*)$`);
  for (let i = 0; i < lines.length; i++) {
    const m = head.exec(lines[i]);
    if (!m) continue;
    if (m[1].trim()) {
      out.push(m[1]);
      continue;
    }
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    for (; j < lines.length && BULLET.test(lines[j]); j++) out.push(lines[j].replace(BULLET, ''));
  }
  return out.map((c) => c.trim().replace(/^`([^`]*)`$/, '$1').trim()).filter((c) => c && c.toLowerCase() !== 'none');
}

export function scopeField(text, name) {
  const m = new RegExp(`^\\*\\*${name}:\\*\\*[ \\t]*(.*)$`, 'm').exec(visibleText(text ?? ''));
  return m ? m[1].trim() : null;
}

export const approvalFile = (root, phase) => ppPath(root, 'approvals', `phase-${phase}.json`);
export const gateFile = (root, phase) => ppPath(root, 'gates', `phase-${phase}.json`);
export const reviewFile = (root, phase, kind) => ppPath(root, 'reviews', `phase-${phase}-${kind}.md`);
export const runFile = (root, phase) => ppPath(root, 'runs', `phase-${phase}-checks.json`);
export const blockFile = (root, phase) => ppPath(root, 'blocks', `phase-${phase}.json`);

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

const SCOPE_FILES = ['scope.md', 'tasks.md', 'screens.md'];

export function scopeText(root, phase) {
  const dir = phaseDir(root, phase);
  return (dir && readText(join(dir, 'scope.md'))) ?? '';
}

export const gateRuns = (root, phase) => scopeCommands(scopeText(root, phase), SCOPE_LINES.gateRuns);

export function scopeBudget(root, phase) {
  const value = scopeField(scopeText(root, phase), SCOPE_LINES.budget) ?? '';
  const amount = (unit) => {
    const m = new RegExp(`(\\d[\\d,_]*(?:\\.\\d+)?)\\s*(k)?\\s*(?:${unit})\\b`, 'i').exec(value);
    if (!m) return null;
    const n = Number(m[1].replace(/[,_]/g, '')) * (m[2] ? 1000 : 1);
    return Number.isFinite(n) ? Math.round(n) : null;
  };
  const lines = amount('lines?|loc');
  const files = amount('files?');
  return lines !== null || files !== null ? { lines, files } : null;
}

export const lockedTests = (root, phase) => [...new Set(scopeList(scopeText(root, phase), SCOPE_LINES.lockedTests))].sort();

export function lockedDigest(root, path) {
  const rel = toProjectPath(root, path);
  if (!rel) return 'outside';
  try {
    return sha256(readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n'));
  } catch {
    return 'missing';
  }
}

export const lockedDigests = (root, phase) => Object.fromEntries(lockedTests(root, phase).map((p) => [p, lockedDigest(root, p)]));

export function changedLocked(root, phase) {
  const locked = readJson(approvalFile(root, phase), null)?.locked;
  if (!locked || typeof locked !== 'object') return [];
  return Object.keys(locked)
    .filter((p) => locked[p] !== lockedDigest(root, p))
    .sort();
}

const lf = (text) => text.replace(/\r\n/g, '\n');
export const SIM_DIR = 'sim';
const SIM_MAX_FILES = 1000;
const SIM_MAX_BYTES = 16 * 1024 * 1024;
export const proofRequired = (root, phase) => (scopeField(scopeText(root, phase), SCOPE_LINES.proof) ?? '').toLowerCase() === 'required';

// Every entry under sim/ by the name the file system gives it, so a rename in case only, a link or a hard link changes the map.
export function simDigests(root) {
  const out = Object.create(null);
  let seen = 0;
  const walk = (rel) => {
    let names;
    try {
      names = readdirSync(join(root, rel)).sort();
    } catch {
      return;
    }
    for (const name of names) {
      const path = `${rel}/${name}`;
      if (++seen > SIM_MAX_FILES) return void (out[`${SIM_DIR}/...`] = 'too-many');
      try {
        const st = lstatSync(join(root, path));
        if (st.isSymbolicLink()) out[path] = `link:${sha256(readlinkSync(join(root, path)))}`;
        else if (st.isDirectory()) walk(path);
        else if (!st.isFile()) out[path] = 'not-a-file';
        else if (st.size > SIM_MAX_BYTES) out[path] = `too-large:${st.size}`;
        else {
          const bytes = readFileSync(join(root, path));
          out[path] = `${st.nlink > 1 ? 'hardlink:' : ''}${sha256(bytes.includes(0) ? bytes : bytes.toString('utf8').replace(/\r\n/g, '\n'))}`;
        }
      } catch {
        out[path] = 'unreadable';
      }
    }
  };
  try {
    if (lstatSync(join(root, SIM_DIR)).isSymbolicLink()) out[SIM_DIR] = 'link';
    else walk(SIM_DIR);
  } catch {
    // no sim/ folder
  }
  return out;
}

// The hash of sim/ that the run records, the approval and the gate compare.
export const simHash = (files) => sha256(JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))));

export function changedSim(root, phase) {
  const signed = readJson(approvalFile(root, phase), null)?.proof?.files;
  if (!signed || typeof signed !== 'object') return [];
  const now = simDigests(root);
  return [...new Set([...Object.keys(signed), ...Object.keys(now)])].filter((p) => signed[p] !== now[p]).sort();
}

const approvedAs = (root, phase) => {
  try {
    return readdirSync(ppPath(root, 'approvals')).some((n) => /^phase-\d{1,3}\.json$/.test(n) && Number(n.slice(6, -5)) === Number(phase));
  } catch {
    return false;
  }
};

// 'open': a proof phase that is not approved yet, where sim/ may be written. 'signed': one that is, where it may not. null: sim/ is ordinary code.
export function simZone(root, rel, phase = currentPhase(root)) {
  if (!phase || fold(rel).split('/')[0] !== SIM_DIR || !proofRequired(root, phase)) return null;
  if (approvedAs(root, phase)) return 'signed';
  return rel.split('/')[0] === SIM_DIR ? 'open' : null;
}

const unticked = (text) => lf(text).replace(/^([ \t]*(?:[-*+]|\d+[.)])[ \t]+)\[[xX]\]/gm, '$1[ ]');

function scopeHashes(root, phase) {
  const dir = phaseDir(root, phase);
  if (!dir) return null;
  const hash = (normalize) => {
    const parts = SCOPE_FILES.map((name) => `${name}\n${normalize(name, readText(join(dir, name)) ?? '')}`);
    for (const path of lockedTests(root, phase)) parts.push(`locked ${path}\n${lockedDigest(root, path)}`);
    if (proofRequired(root, phase)) parts.push(`sim\n${JSON.stringify(Object.entries(simDigests(root)))}`);
    return sha256(parts.join('\n---\n'));
  };
  return { folded: hash((name, t) => (name === 'tasks.md' ? unticked(t) : lf(t))), raw: hash((_name, t) => t) };
}

export const scopeHash = (root, phase) => scopeHashes(root, phase)?.folded ?? null;

export function configHash(root) {
  const { checks, docPaths } = loadConfig(root);
  const roles = loadRoles(root);
  return sha256(JSON.stringify(roles.present ? { checks, docPaths, roles: signedRoles(roles.table) } : { checks, docPaths }));
}

export const configWhat = (root) => (loadRoles(root).present ? 'checks, doc paths or roles' : 'checks or doc paths');

export function configChanged(root, phase) {
  const approval = readJson(approvalFile(root, phase), null);
  return Boolean(approval?.configHash) && approval.configHash !== configHash(root);
}

export function scopeMatches(root, phase, hash) {
  const now = scopeHashes(root, phase);
  return hash === now?.folded || hash === now?.raw;
}

export function scopeChanged(root, phase) {
  const approval = readJson(approvalFile(root, phase), null);
  return Boolean(approval?.scopeHash) && !scopeMatches(root, phase, approval.scopeHash);
}

export function gitHead(root) {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 20000 });
  return r.status === 0 ? r.stdout.trim() : null;
}
