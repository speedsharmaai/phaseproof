import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { Unreadable } from './stack-yaml.mjs';
import { esc, readCompose, readComposer, readEnv, readGemfile, readGoMod, readGradle, readHelm, readKube, readNpm, readPom, readPyproject, readRequirements, readSpec } from './stack-read.mjs';
import { readJson, ppPath } from './project.mjs';

const TABLE = JSON.parse(readFileSync(new URL('./stack-packages.json', import.meta.url), 'utf8'));

export const MAX_BYTES = 1024 * 1024;
export const SKIP_DIRS = new Set(['node_modules', 'vendor', '.git', '.phaseproof', 'dist', 'build', 'out', 'target', '.next', '.nuxt', 'coverage', '__pycache__', '.venv', 'venv', '.gradle', '.idea', '.terraform', '.cache']);
const KIND_ORDER = ['database', 'cache', 'queue', 'realtime', 'outside API', 'own service'];
const GROUP = { package: 'client', import: 'client', 'key-use': 'client', compose: 'deploy', kubernetes: 'deploy', helm: 'deploy', broker: 'deploy', env: 'env', spec: 'spec' };
const OWN = 3;
const KNOWN = 2;
const GUESS = 1;

const ALIAS = new Map();
const PACKAGES = {};
for (const [key, svc] of Object.entries(TABLE.services)) {
  if (svc.kind !== 'http') for (const n of [key, ...svc.names]) ALIAS.set(n, key);
  for (const eco of ['npm', 'pip', 'go', 'maven', 'composer', 'gem']) for (const p of svc[eco] ?? []) (PACKAGES[eco] ??= new Map()).set(p, key);
}

const GENERIC = new Set(['', 'host', 'api', 'database', 'db', 'app', 'public', 'service', 'server', 'backend', 'frontend', 'site', 'web', 'base']);
const SUFFIX = /-(?:api|url|uri|host|key|brokers|endpoint|dsn|addr|address)$/;
const ENV_KEY = /(?:^|_)(?:URL|URI|HOST|BROKERS|ENDPOINT|API_KEY|DSN)$/;

export function canon(name) {
  let n = String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9.@/]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^next-public-/, '');
  for (let prev = ''; prev !== n; ) {
    prev = n;
    n = n.replace(SUFFIX, '');
  }
  return ALIAS.get(n) ?? n;
}

const serviceOfImage = (image) => ALIAS.get(String(image ?? '').split('@')[0].split('/').pop().split(':')[0].toLowerCase());
const packageKey = (eco, pkg) => PACKAGES[eco]?.get(eco === 'pip' ? pkg.toLowerCase().replace(/_/g, '-') : eco === 'go' ? pkg.replace(/\/v\d+$/, '') : pkg);

export function walk(root) {
  const files = [];
  const visit = (abs, rel, top) => {
    let list;
    try {
      list = readdirSync(abs, { withFileTypes: true });
    } catch (e) {
      if (top) throw e;
      return;
    }
    list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of list) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) visit(join(abs, e.name), r, false);
      } else if (e.isFile()) {
        try {
          if (statSync(join(abs, e.name)).size <= MAX_BYTES) files.push({ rel: r, abs: join(abs, e.name), name: e.name });
        } catch {
          // gone between listing and stat
        }
      }
    }
  };
  visit(root, '', true);
  return files;
}

function readText(abs) {
  try {
    const text = readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}

const COMPOSE = /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/i;
const ENV_FILE = /^(?:\.env(?:\..+)?|.+\.env)$/;
const JSON_SPEC = /^(?:openapi|swagger|asyncapi).*\.json$/i;
const UNRECOGNISED = /^(?:Cargo\.toml|mix\.exs|build\.sbt|pubspec\.yaml|Package\.swift|project\.clj|Pipfile|.+\.csproj)$/;
const MANIFESTS = [
  [/^package\.json$/, 'npm', readNpm],
  [/^composer\.json$/, 'composer', readComposer],
  [/^go\.mod$/, 'go', readGoMod],
  [/^pom\.xml$/, 'maven', readPom],
  [/^build\.gradle(?:\.kts)?$/, 'maven', readGradle],
  [/^Gemfile$/, 'gem', readGemfile],
  [/^pyproject\.toml$/, 'pip', readPyproject],
  [/^requirements.*\.txt$/, 'pip', readRequirements],
];
const LANGS = { npm: /\.(?:[cm]?[jt]s|[jt]sx)$/, pip: /\.py$/, go: /\.go$/, maven: /\.(?:java|kt|scala)$/, composer: /\.php$/, gem: /\.rb$/ };
const IS_TEST = /(?:^|\/)(?:tests?|__tests__|spec|e2e|__mocks__|testdata)\/|\.(?:test|spec)\.[^./]+$|(?:^|\/)test_[^/]*\.py$|_test\.(?:go|py)$|Tests?\.java$|(?:^|\/)conftest\.py$/;

const dirOf = (rel) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '.');
const related = (a, b) => a === b || a === '.' || b === '.' || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
const within = (dir, rel) => dir === '.' || rel.startsWith(`${dir}/`);

function importPattern(eco, pkg) {
  const imports = TABLE.imports;
  switch (eco) {
    case 'npm':
      return new RegExp(`(?:from\\s*|require\\s*\\(\\s*|import\\s*\\(?\\s*)['"]${esc(pkg)}(?:/[^'"]*)?['"]`);
    case 'pip': {
      const mod = imports.pip[pkg.toLowerCase()] ?? pkg.toLowerCase().replace(/-/g, '_');
      return new RegExp(`^\\s*(?:import|from)\\s+${esc(mod)}(?![\\w])`);
    }
    case 'go':
      return new RegExp(`^\\s*(?:import\\s+)?(?:[\\w.]+\\s+)?"${esc(pkg)}(?:/[^"]*)?"\\s*$`);
    case 'maven': {
      const [group] = pkg.split(':');
      return new RegExp(`^\\s*import\\s+(?:static\\s+)?${esc(imports.maven[pkg] ?? imports.maven[group] ?? group)}\\b`);
    }
    case 'composer':
      return new RegExp(`(?:^\\s*use\\s+|new\\s+)\\\\?${esc(imports.composer[pkg] ?? pkg.split('/')[0])}\\b`);
    default:
      return new RegExp(`^\\s*require\\s+['"]${esc(pkg)}(?:/[^'"]*)?['"]`);
  }
}

export function scanStack(root) {
  const files = walk(root);
  const unread = [];
  const unrecognised = [];
  const inputs = [];
  const manifests = [];
  const composes = [];
  const kubes = [];
  const helms = [];
  const specs = [];
  const envs = [];
  const sources = [];

  const attempt = (f, read) => {
    const text = readText(f.abs);
    if (text === null) return null;
    try {
      const got = read(text);
      inputs.push(f.rel);
      return got;
    } catch (e) {
      if (!(e instanceof Unreadable)) throw e;
      unread.push({ file: f.rel, reason: e.message });
      return null;
    }
  };

  for (const f of files) {
    const folder = dirOf(f.rel);
    const manifest = MANIFESTS.find(([re]) => re.test(f.name));
    if (ENV_FILE.test(f.name)) {
      const text = readText(f.abs);
      if (text !== null) envs.push({ file: f.rel, folder, keys: readEnv(text) });
    } else if (manifest) {
      const got = attempt(f, manifest[2]);
      if (got) manifests.push({ ...got, eco: manifest[1], file: f.rel, folder });
    } else if (UNRECOGNISED.test(f.name)) unrecognised.push(f.rel);
    else if (JSON_SPEC.test(f.name)) unread.push({ file: f.rel, reason: 'JSON specs are not read, only YAML ones' });
    else if (/\.ya?ml$/i.test(f.name)) {
      const text = readText(f.abs);
      if (text === null) continue;
      if (/^(?:openapi|swagger|asyncapi)\s*:/m.test(text)) {
        const got = attempt(f, readSpec);
        if (got) specs.push({ ...got, file: f.rel, folder });
      } else if (COMPOSE.test(f.name) || (!/^values/i.test(f.name) && /^services\s*:/m.test(text) && !/^apiVersion\s*:/m.test(text))) {
        const got = attempt(f, readCompose);
        if (got) composes.push({ file: f.rel, folder, services: got });
      } else if (/^values.*\.ya?ml$/i.test(f.name)) {
        const got = attempt(f, readHelm);
        if (got) helms.push({ file: f.rel, folder, workloads: got });
      } else if (/^apiVersion\s*:/m.test(text) && /^kind\s*:/m.test(text)) {
        const got = text.includes('{{') ? (unread.push({ file: f.rel, reason: 'a Helm template, which needs rendering first' }), null) : attempt(f, readKube);
        if (got) kubes.push({ file: f.rel, folder, workloads: got });
      }
    } else {
      const eco = Object.keys(LANGS).find((k) => LANGS[k].test(f.name));
      if (eco && !IS_TEST.test(f.rel)) sources.push({ rel: f.rel, abs: f.abs, eco, folder, lines: null });
    }
  }

  const linesOf = (src) => {
    src.lines ??= (readText(src.abs) ?? '').split('\n');
    return src.lines;
  };
  const firstMatch = (list, re) => {
    for (const src of list) {
      const at = linesOf(src).findIndex((l) => re.test(l));
      if (at >= 0) return { file: src.rel, line: at + 1 };
    }
    return null;
  };
  for (const m of manifests) m.sources = [];
  for (const src of sources) {
    const owner = manifests.filter((m) => m.eco === src.eco && within(m.folder, src.rel)).sort((a, b) => b.folder.length - a.folder.length)[0];
    owner?.sources.push(src);
  }

  const entries = new Map();
  const appNames = new Set(manifests.map((m) => m.name).filter(Boolean).map(canon));
  const appFolders = new Set(manifests.map((m) => m.folder));
  const built = [];
  const find = (name, folder) => [...entries.values()].filter((e) => e.canon === name && related(e.folder, folder));
  const make = (name, folder) => {
    const key = `${name}@${folder}`;
    if (!entries.has(key)) entries.set(key, { canon: name, folder, kind: 'outside API', rank: 0, evidence: [] });
    return entries.get(key);
  };
  const raise = (e, kind, rank) => {
    if (kind && rank > e.rank) Object.assign(e, { kind, rank });
  };
  const add = (e, ev) => {
    if (!e.evidence.some((x) => x.type === ev.type && x.file === ev.file && x.line === ev.line)) e.evidence.push(ev);
  };
  const kindOf = (name) => TABLE.services[name]?.kind;
  const attach = (name, folder, evidence, { kind, rank, display, service } = {}) => {
    const targets = find(name, folder);
    if (!targets.length) targets.push(make(name, folder));
    for (const e of targets) {
      raise(e, kindOf(name) ?? kind, kindOf(name) ? KNOWN : (rank ?? GUESS));
      if (display) e.display = display;
      if (service) e.service = service;
      for (const ev of evidence) add(e, ev);
    }
    return targets;
  };

  const unusedCandidates = [];
  for (const m of manifests) {
    for (const d of m.deps) {
      const key = packageKey(m.eco, d.pkg);
      if (!key) continue;
      const svc = TABLE.services[key];
      const found = firstMatch(m.sources, importPattern(m.eco, d.pkg));
      if (svc.kind === 'http' || !found) {
        if (!found) unusedCandidates.push({ package: d.pkg, key, kind: svc.kind, folder: m.folder, file: m.file, line: d.line });
        continue;
      }
      const e = make(key, m.folder);
      raise(e, svc.kind, KNOWN);
      add(e, { type: 'package', file: m.file, line: d.line, note: d.pkg });
      add(e, { type: 'import', file: found.file, line: found.line });
      if (svc.sdk) e.sdk = d.pkg;
    }
  }

  const keyUse = (folder, key) => {
    const re = new RegExp(`(?<![A-Za-z0-9_])${esc(key)}(?![A-Za-z0-9_])`);
    return firstMatch(sources.filter((s) => within(folder, s.rel)), re);
  };
  const envStems = new Set();
  for (const env of envs) {
    for (const { key, line } of env.keys) {
      if (!ENV_KEY.test(key)) continue;
      const name = canon(key);
      if (GENERIC.has(name) || appNames.has(name)) continue;
      envStems.add(name);
      const used = keyUse(env.folder, key);
      attach(name, env.folder, [{ type: 'env', file: env.file, line, note: key }, ...(used ? [{ type: 'key-use', file: used.file, line: used.line, note: key }] : [])]);
    }
  }

  const deploy = (type, file, folder, w, own) => {
    const infra = serviceOfImage(w.image);
    const name = canon(w.name);
    const ev = { type, file, line: w.imageLine ?? w.line, note: w.image };
    const service = { name: w.name, ...(w.image ? { image: w.image } : {}), ...(w.ports?.length ? { ports: w.ports } : {}) };
    if (infra && TABLE.services[infra].kind !== 'http') attach(infra, folder, [ev], { service });
    else if (own) attach(name, folder, [{ ...ev, line: w.line }], { kind: 'own service', rank: OWN, display: w.name, service });
  };
  for (const c of composes) {
    for (const s of c.services) {
      if (s.build) {
        const context = posix.normalize(posix.join(c.folder === '.' ? '' : c.folder, s.build.context)) || '.';
        const app = appFolders.has(context === '' ? '.' : context) || appNames.has(canon(s.name));
        built.push({ service: s.name, file: c.file, line: s.line, context, app });
        deploy('compose', c.file, c.folder, { ...s, image: undefined }, !app);
      } else deploy('compose', c.file, c.folder, s, false);
    }
  }
  for (const k of kubes) for (const w of k.workloads) deploy('kubernetes', k.file, k.folder, w, !appNames.has(canon(w.name)) && envStems.has(canon(w.name)));
  for (const h of helms) for (const w of h.workloads) deploy('helm', h.file, h.folder, w, !appNames.has(canon(w.name)) && envStems.has(canon(w.name)));

  const unmatchedSpecs = [];
  for (const s of specs) {
    const ev = { type: 'spec', file: s.file, line: s.titleLine, note: s.title };
    if (s.type === 'openapi') {
      const targets = find(canon(s.title), s.folder);
      if (!targets.length) unmatchedSpecs.push({ file: s.file, title: s.title, type: s.type, operations: s.operations.map((o) => o.op) });
      for (const e of targets) {
        add(e, ev);
        e.operations = s.operations.map((o) => ({ op: o.op, file: s.file, line: o.line }));
        e.contract = { source: 'spec', file: s.file };
      }
    } else {
      const broker = ALIAS.get(s.protocol) ?? ALIAS.get(s.protocol.replace(/s$/, ''));
      const brokers = broker ? find(broker, s.folder) : [];
      if (!brokers.length) unmatchedSpecs.push({ file: s.file, title: s.title, type: s.type, operations: s.channels.map((c) => c.name) });
      for (const b of brokers) {
        for (const c of s.channels) {
          const e = make(`channel:${c.name}`, b.folder);
          Object.assign(e, { kind: 'queue', rank: OWN, display: c.name, via: b.display ?? b.canon });
          add(e, { type: 'spec', file: s.file, line: c.line, note: c.name });
          add(e, { ...(b.evidence.find((x) => GROUP[x.type] === 'deploy') ?? b.evidence[0]), type: 'broker' });
          e.operations = c.operations.map((o) => ({ ...o, file: s.file }));
        }
      }
    }
  }

  const unused = [];
  for (const u of unusedCandidates) {
    const targets = u.kind === 'http' ? [] : find(u.key, u.folder);
    if (targets.length) for (const e of targets) add(e, { type: 'package', file: u.file, line: u.line, note: `${u.package} (no import found)` });
    else unused.push({ package: u.package, kind: u.kind, name: u.key, folder: u.folder, file: u.file, line: u.line });
  }

  const list = [...entries.values()].map((e) => {
    const groups = new Set(e.evidence.map((x) => GROUP[x.type]));
    const out = { kind: e.kind, name: e.display ?? e.canon, folder: e.folder, strength: groups.size >= 2 ? 'strong' : 'weak', evidence: e.evidence };
    if (e.via) out.via = e.via;
    if (e.service) out.service = e.service;
    if (e.operations) out.operations = e.operations;
    if (e.kind === 'outside API') out.contract = e.contract ?? (e.sdk ? { source: 'sdk', package: e.sdk } : { source: 'calls' });
    return out;
  });
  list.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name) || a.folder.localeCompare(b.folder));
  unused.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);

  return { version: 1, entries: list, unused, built, specs: unmatchedSpecs, unread, unrecognised, inputs: [...new Set(inputs)].sort() };
}

const where = (e) => e.evidence.map((x) => `${x.file}:${x.line}`).join('  ');

export function formatStack(result) {
  const out = [];
  for (const kind of KIND_ORDER) {
    const rows = result.entries.filter((e) => e.kind === kind);
    if (!rows.length) continue;
    out.push(kind);
    const w = Math.max(...rows.map((e) => e.name.length));
    for (const e of rows) out.push(`  ${e.name.padEnd(w)}  ${e.folder}  ${e.strength === 'strong' ? 'agreed' : 'one source only'}  ${where(e)}`);
  }
  if (!result.entries.length) out.push('no dependencies found');
  if (result.unused.length) {
    out.push('installed, not used (no import line found)');
    for (const u of result.unused) out.push(`  ${u.package}  ${u.kind}: ${u.name}  ${u.folder}  ${u.file}:${u.line}`);
  }
  if (result.specs.length) {
    out.push('specs that match no dependency (they may describe this project\'s own API)');
    for (const s of result.specs) out.push(`  ${s.file}  ${s.title}`);
  }
  for (const u of result.unread) out.push(`could not read ${u.file}: ${u.reason}`);
  for (const f of result.unrecognised) out.push(`manifest not recognised: ${f}`);
  return out.join('\n');
}

export function staleStack(root) {
  const saved = readJson(ppPath(root, 'stack.json'), null);
  if (!saved || !Array.isArray(saved.inputs)) return [];
  let at;
  try {
    at = statSync(ppPath(root, 'stack.json')).mtimeMs;
  } catch {
    return [];
  }
  return saved.inputs
    .map((rel) => {
      try {
        return { rel, time: statSync(join(root, rel)).mtimeMs };
      } catch {
        return { rel, time: Infinity };
      }
    })
    .filter((f) => f.time > at)
    .sort((a, b) => b.time - a.time)
    .map((f) => f.rel);
}
