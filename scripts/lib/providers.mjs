import { accessSync, appendFileSync, constants, existsSync, mkdirSync, realpathSync, renameSync, statSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { hostsOther } from './install.mjs';
import { currentPhase, padPhase, ppPath, readJson, readText, sha256, writeJson } from './project.mjs';

const http = (baseUrl, keyEnv, maxChars) => ({ kind: 'http', baseUrl, keyEnv, maxChars, timeoutMs: 300000 });

export const BUILTIN = {
  codex: { kind: 'command', command: ['codex', 'exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '-m', '{model}', '-o', '{out}', '-'], input: 'stdin', maxChars: 600000, timeoutMs: 900000 },
  ollama: http('http://localhost:11434/v1', null, 16000),
  lmstudio: http('http://localhost:1234/v1', null, 16000),
  openai: http('https://api.openai.com/v1', 'OPENAI_API_KEY', 400000),
  deepseek: http('https://api.deepseek.com', 'DEEPSEEK_API_KEY', 200000),
  gemini: http('https://generativelanguage.googleapis.com/v1beta/openai', 'GEMINI_API_KEY', 1000000),
  openrouter: http('https://openrouter.ai/api/v1', 'OPENROUTER_API_KEY', 300000),
  groq: http('https://api.groq.com/openai/v1', 'GROQ_API_KEY', 60000),
};

// Offered only where the first review is fetched by the script: a project with another host installed, or a role that names it.
export const CLAUDE = { kind: 'command', command: ['claude', '-p', '--model', '{model}', '--permission-mode', 'plan', '--no-session-persistence'], input: 'stdin', maxChars: 600000, timeoutMs: 900000 };

const FIELDS = {
  http: ['kind', 'baseUrl', 'keyEnv', 'headers', 'maxChars', 'timeoutMs'],
  command: ['kind', 'command', 'input', 'maxChars', 'timeoutMs'],
};
const NAME = /^[a-z][a-z0-9-]{0,30}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const positive = (v) => Number.isInteger(v) && v > 0;

function validate(name, p, problems) {
  const at = (field, message) => problems.push({ key: `providers.${name}.${field}`, message });
  if (!NAME.test(name)) problems.push({ key: `providers.${name}`, message: 'is not a usable name (lowercase letters, digits and -)' });
  if (!FIELDS[p.kind]) return at('kind', `${JSON.stringify(p.kind)} is not a kind. Use "http" or "command"`);
  for (const field of Object.keys(p)) if (!FIELDS[p.kind].includes(field)) at(field, `is not a setting of a ${p.kind} provider. Use ${FIELDS[p.kind].join(', ')}`);
  if (p.maxChars !== undefined && !positive(p.maxChars)) at('maxChars', 'must be a whole number above 0 (characters)');
  if (p.timeoutMs !== undefined && !positive(p.timeoutMs)) at('timeoutMs', 'must be a whole number above 0 (milliseconds)');
  if (p.kind === 'http') {
    let url = null;
    try {
      url = new URL(String(p.baseUrl));
    } catch {
      // reported below
    }
    if (!url || !['http:', 'https:'].includes(url.protocol)) at('baseUrl', `${JSON.stringify(p.baseUrl)} is not an http or https address`);
    else if (url.username || url.password) at('baseUrl', 'must not contain a user name or password; keys come from the environment variable named in keyEnv');
    if (p.keyEnv === undefined) at('keyEnv', 'is missing. Name the environment variable that holds the key, or write null when the server needs none');
    else if (p.keyEnv !== null && !(typeof p.keyEnv === 'string' && ENV_NAME.test(p.keyEnv))) at('keyEnv', 'must be the name of an environment variable (not the key itself), or null');
    if (p.headers !== undefined && !(isObject(p.headers) && Object.values(p.headers).every((v) => typeof v === 'string'))) at('headers', 'must be an object of text values');
  } else {
    if (!Array.isArray(p.command) || !p.command.length || !p.command.every((a) => typeof a === 'string' && a)) at('command', 'must be a list of arguments, the program first, like ["codex", "exec", "{prompt}"]');
    if (p.input !== undefined && !['stdin', 'arg'].includes(p.input)) at('input', 'must be "stdin" or "arg"');
    if (p.input === 'arg' && Array.isArray(p.command) && !p.command.includes('{prompt}')) at('command', 'needs a {prompt} argument when input is "arg"');
  }
}

export function resolveProviders(raw, { claude = false } = {}) {
  const problems = [];
  const given = isObject(raw) ? raw : {};
  if (raw !== undefined && !isObject(raw)) problems.push({ key: 'providers', message: 'must be an object with one entry per provider' });
  const providers = {};
  const builtin = claude ? { ...BUILTIN, claude: CLAUDE } : BUILTIN;
  for (const name of [...new Set([...Object.keys(builtin), ...Object.keys(given)])]) {
    const entry = given[name];
    const base = builtin[name];
    if (entry !== undefined && !isObject(entry)) {
      problems.push({ key: `providers.${name}`, message: 'must be an object' });
      continue;
    }
    const merged = entry === undefined ? { ...base } : entry.kind === undefined || entry.kind === base?.kind ? { ...base, ...entry } : { ...entry };
    const before = problems.length;
    validate(name, merged, problems);
    if (problems.length === before) providers[name] = { maxChars: 400000, timeoutMs: merged.kind === 'command' ? 900000 : 300000, ...merged };
  }
  return { providers, problems };
}

export function loadProviders(root) {
  const raw = readJson(ppPath(root, 'config.json'), {});
  return resolveProviders(isObject(raw) ? raw.providers : undefined, { claude: hostsOther(root) || namesClaude(raw) });
}

const namesClaude = (raw) => JSON.stringify(isObject(raw) ? raw.roles ?? null : null).includes('"provider":"claude"');

const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : isObject(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));
export const settingsHash = (p) => sha256(canonical(p));
export const where = (p) => (p.kind === 'http' ? p.baseUrl.replace(/\/+$/, '') : p.command.join(' '));
export const hostOf = (p) => (p.kind === 'http' ? new URL(p.baseUrl).host : p.command[0]);
export const isLocalHost = (p) => p.kind === 'http' && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(p.baseUrl).hostname);

export function resolveProgram(root, name, env = process.env) {
  const exts = process.platform === 'win32' ? ['', ...(env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean)] : [''];
  const bare = !/[\\/]/.test(name);
  for (const dir of bare ? (env.PATH || '').split(delimiter).filter(Boolean) : [root]) {
    for (const ext of exts) {
      const file = isAbsolute(name) ? `${name}${ext}` : join(resolve(root, dir), `${name}${ext}`);
      try {
        if (!statSync(file).isFile()) continue;
        accessSync(file, constants.X_OK);
        return realpathSync(file);
      } catch {
        // not here
      }
    }
  }
  return null;
}

export const allowFile = (root) => ppPath(root, 'approvals', 'providers.json');
export const ledgerFile = (root) => ppPath(root, 'runs', 'outside-reviews.jsonl');

export function readAllowed(root) {
  const raw = readJson(allowFile(root), null);
  return isObject(raw) && isObject(raw.providers) ? raw : { providers: {} };
}

export function allowState(root, p, name = p.name) {
  const record = readAllowed(root).providers[name];
  if (!record) return 'not allowed';
  return record.hash === settingsHash(p) ? 'allowed' : 'changed since allowed';
}

export function readLedger(root) {
  const lines = (readText(ledgerFile(root)) ?? '').split('\n').filter(Boolean);
  const anchor = readAllowed(root).ledger ?? { count: 0, head: '' };
  const entries = [];
  let head = '';
  const bad = (why) => ({ ok: false, why: `the record of outside reviews was changed outside phaseproof (${why}). The owner runs phaseproof allow <provider> to start it again`, entries: [], head });
  for (const [i, line] of lines.entries()) {
    let e = null;
    try {
      e = JSON.parse(line);
    } catch {
      return bad(`line ${i + 1} cannot be read`);
    }
    if (!isObject(e) || e.prev !== head) return bad(`line ${i + 1} does not follow line ${i}`);
    entries.push(e);
    head = sha256(line);
  }
  if (lines.length !== anchor.count || head !== anchor.head) return bad(`${lines.length} lines found, ${anchor.count} expected`);
  return { ok: true, entries, head };
}

export function appendLedger(root, entry) {
  const ledger = readLedger(root);
  if (!ledger.ok) throw new Error(ledger.why);
  const line = JSON.stringify({ ...entry, prev: ledger.head });
  mkdirSync(dirname(ledgerFile(root)), { recursive: true });
  appendFileSync(ledgerFile(root), `${line}\n`);
  writeJson(allowFile(root), { ...readAllowed(root), ledger: { count: ledger.entries.length + 1, head: sha256(line) } });
}

export const reviewsOf = (entries, match) => entries.filter((e) => e.type === 'review' && Object.entries(match).every(([k, v]) => e[k] === v));

const asked = (provider) => provider.replace(/^first:/, '');

export function lastAsked(entries, { phase, kind, provider }, settings) {
  const reset = entries.findLastIndex((e) => e.type === 'reset' && e.provider === asked(provider) && e.phase === phase);
  return reviewsOf(entries.slice(reset + 1), { phase, kind, provider }).filter((e) => e.settings === settings).at(-1);
}

const countsFile = (root) => {
  const r = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8', timeout: 20000 });
  return r.status === 0 && r.stdout.trim() ? join(resolve(root, r.stdout.trim()), 'phaseproof', 'outside-rounds.json') : null;
};
const countKey = ({ phase, kind, provider }) => `${phase}|${kind}|${provider}`;
const readCounts = (root) => {
  const file = countsFile(root);
  const raw = file ? readJson(file, {}) : {};
  return { file, counts: isObject(raw) ? raw : {} };
};

export const gitCount = (root, key) => Number(readCounts(root).counts[countKey(key)]) || 0;

const askedKey = ({ phase, kind, provider }, fingerprint, settings) => `${phase}|${kind}|${provider}|${fingerprint}|${settings}`;
export const gitAsked = (root, key, fingerprint, settings) => Boolean(readCounts(root).counts.asked?.[askedKey(key, fingerprint, settings)]);

export const lockFile = (root) => ppPath(root, 'runs', 'outside-reviews.lock');

export const reasonOf = (e) => ({ EACCES: 'is read-only for this user', EPERM: 'is read-only for this user', EROFS: 'is on a read-only disk', EISDIR: 'is a folder where a file should be', ENOTDIR: 'has a file where a folder should be' })[e.code] ?? `cannot be used (${e.code ?? e.message})`;

function creatable(file) {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    try {
      if (!statSync(dir).isDirectory()) return 'cannot be created: a file is in the way';
      accessSync(dir, constants.W_OK | constants.X_OK);
      return null;
    } catch (e) {
      if (e.code !== 'ENOENT' || dirname(dir) === dir) return reasonOf(e);
    }
  }
}

export function assertWritable(root, extra = []) {
  for (const file of [ledgerFile(root), allowFile(root), countsFile(root), lockFile(root), ...extra]) {
    if (!file) continue;
    let why = null;
    try {
      if (statSync(file).isDirectory()) why = 'is a folder where a file should be';
      else accessSync(file, constants.W_OK);
    } catch (e) {
      why = e.code === 'ENOENT' ? creatable(file) : reasonOf(e);
    }
    if (why) throw new Error(`${file} ${why}, so nothing was sent. Fix that path, then try again`);
  }
}

export function bumpCount(root, key, asked = null) {
  const { file, counts } = readCounts(root);
  if (!file) return true;
  try {
    const next = { ...counts, [countKey(key)]: (Number(counts[countKey(key)]) || 0) + 1 };
    if (asked) next.asked = { ...(isObject(counts.asked) ? counts.asked : {}), [askedKey(key, asked.fingerprint, asked.settings)]: true };
    writeJson(file, next);
    return true;
  } catch {
    return false;
  }
}

function resetCounts(root, { phase, provider }) {
  const { file, counts } = readCounts(root);
  if (!file) return;
  const keep = (k) => !k.startsWith(`${phase}|`) || !(k.endsWith(`|${provider}`) || asked(k.split('|')[2] ?? '') === provider);
  const next = Object.fromEntries(Object.entries(counts).filter(([k]) => k !== 'asked' && keep(k)));
  next.asked = Object.fromEntries(Object.entries(isObject(counts.asked) ? counts.asked : {}).filter(([k]) => keep(k)));
  writeJson(file, next);
}

export function roundsUsed(entries, { phase, kind, provider }) {
  const reset = entries.findLastIndex((e) => e.type === 'reset' && e.provider === asked(provider) && e.phase === phase);
  return reviewsOf(entries.slice(reset + 1), { phase, kind, provider }).length;
}

export const sees = (p) =>
  p.kind === 'http'
    ? `It will receive the phase docs and the diff, without files that look like secrets, at ${hostOf(p)}${isLocalHost(p) ? ' (this computer)' : ''}.`
    : 'It runs in your project folder and can read every file in it, including files that look like secrets.';

export function allowProvider(root, name, env = process.env) {
  assertWritable(root);
  const { providers, problems } = loadProviders(root);
  const own = problems.filter((p) => p.key === `providers.${name}` || p.key.startsWith(`providers.${name}.`));
  if (own.length) throw new Error(`${own[0].key} ${own[0].message} (.phaseproof/config.json)`);
  const p = providers[name];
  if (!p) throw new Error(`${name} is not a provider. Known: ${Object.keys(providers).join(', ')}`);
  const path = p.kind === 'command' ? resolveProgram(root, p.command[0], env) : null;
  if (p.kind === 'command' && !path) throw new Error(`${p.command[0]} was not found on PATH, so ${name} cannot be allowed`);
  if (path && /\.(cmd|bat)$/i.test(path)) throw new Error(`${path} is a .cmd or .bat file, which phaseproof does not run. Point the provider's command at the .exe, or at node and the script`);
  const phase = padPhase(currentPhase(root));
  if (!readLedger(root).ok) {
    if (existsSync(ledgerFile(root))) renameSync(ledgerFile(root), `${ledgerFile(root)}.damaged-${Date.now()}`);
    writeJson(allowFile(root), { ...readAllowed(root), ledger: { count: 0, head: '' } });
  }
  const record = readAllowed(root);
  writeJson(allowFile(root), { ...record, providers: { ...record.providers, [name]: { settings: p, hash: settingsHash(p), ...(path ? { path } : {}), allowedAt: new Date().toISOString() } } });
  appendLedger(root, { type: 'reset', provider: name, phase });
  resetCounts(root, { phase, provider: name });
  const key = p.kind === 'http' ? (p.keyEnv ? `Key: read from the environment variable ${p.keyEnv}, never written to a file.` : 'Key: none needed.') : 'Key: none; the tool uses its own sign-in.';
  const plain = p.kind === 'http' && new URL(p.baseUrl).protocol === 'http:' && !isLocalHost(p) ? ['Warning: this address is not encrypted, so the phase travels in clear text.'] : [];
  return [...plain, `${name} allowed (${p.kind}): ${path ? `${path} ${p.command.slice(1).join(' ')}` : where(p)}`, key, sees(p), `Its round count for phase ${phase} starts again. Undo with: phaseproof allow --remove ${name}`];
}

export function removeProvider(root, name) {
  const record = readAllowed(root);
  if (!record.providers[name]) throw new Error(`${name} is not allowed`);
  const { [name]: _gone, ...rest } = record.providers;
  writeJson(allowFile(root), { ...record, providers: rest });
  return `${name} is no longer allowed`;
}

export function providerRows(root, env = process.env) {
  return Object.entries(loadProviders(root).providers).map(([name, p]) => {
    const missing = p.kind === 'command' ? (resolveProgram(root, p.command[0], env) ? null : `${p.command[0]} not on PATH`) : p.keyEnv && !env[p.keyEnv] ? `${p.keyEnv} is not set` : null;
    return { name, kind: p.kind, where: where(p), state: allowState(root, p, name), ready: missing ? `not ready: ${missing}` : 'ready' };
  });
}
