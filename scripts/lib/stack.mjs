import { lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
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

const GENERIC = new Set(['', 'host', 'url', 'api', 'database', 'db', 'app', 'public', 'service', 'server', 'backend', 'frontend', 'site', 'web', 'base']);
const SUFFIX = /-(?:api|url|uri|host|key|brokers|endpoint|dsn|addr|address)$/;
const ENV_KEY = /(?:^|_)(?:URL|URI|HOST|BROKERS|ENDPOINT|API_KEY|DSN)$/;

export function canon(name) {
  let n = String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9.@/]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^(?:next-public|nuxt-public|nuxt|vite|public|react-app|expo-public)-/, '');
  for (let prev = ''; prev !== n; ) {
    prev = n;
    n = n.replace(SUFFIX, '');
  }
  return ALIAS.get(n) ?? n;
}

const serviceOfImage = (image) => ALIAS.get(String(image ?? '').split('@')[0].split('/').pop().split(':')[0].toLowerCase());
const packageKey = (eco, pkg) => PACKAGES[eco]?.get(eco === 'pip' ? pkg.toLowerCase().replace(/_/g, '-') : eco === 'go' ? pkg.replace(/\/v\d+$/, '') : pkg);

const COMPOSE = /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/i;
const ENV_FILE = /^(?:\.env(?:\..+)?|.+\.env)$/;
const JSON_SPEC = /^(?:openapi|swagger|asyncapi).*\.json$/i;
const UNRECOGNISED = /^(?:Cargo\.toml|mix\.exs|build\.sbt|pubspec\.yaml|Package\.swift|project\.clj|Pipfile|setup\.py|setup\.cfg|.+\.csproj)$/;
const MANIFESTS = [
  [/^package\.json$/, 'npm', readNpm],
  [/^composer\.json$/, 'composer', readComposer],
  [/^go\.mod$/, 'go', readGoMod],
  [/^pom\.xml$/, 'maven', readPom],
  [/^build\.gradle(?:\.kts)?$/, 'maven', readGradle],
  [/^Gemfile$/, 'gem', readGemfile],
  [/^pyproject\.toml$/, 'pip', readPyproject],
  [/^(?:.+[-_.])?requirements(?:[-_.].*)?\.txt$/i, 'pip', readRequirements],
];
const DEV_WORDS = new Set(['dev', 'test', 'tests', 'testing', 'lint', 'docs', 'ci', 'local', 'optional']);
const DEPLOY = new Set(['compose', 'kubernetes', 'helm', 'broker']);
const devRequirements = (name) => /requirements/i.test(name) && MANIFESTS[7][0].test(name) && name.replace(/\.txt$/i, '').toLowerCase().split(/[-_.]/).some((w) => DEV_WORDS.has(w));
const CONFIG = (name) => ENV_FILE.test(name) || /\.ya?ml$/i.test(name) || JSON_SPEC.test(name) || MANIFESTS.some(([re]) => re.test(name));
const LANGS = { npm: /\.(?:[cm]?[jt]s|[jt]sx)$/, pip: /\.py$/, go: /\.go$/, maven: /\.(?:java|kt|scala)$/, composer: /\.php$/, gem: /\.rb$/ };
const IS_TEST = /(?:^|\/)(?:tests?|__tests__|spec|e2e|__mocks__|testdata)\/|\.(?:test|spec)\.[^./]+$|(?:^|\/)test_[^/]*\.py$|_test\.(?:go|py)$|Tests?\.java$|(?:^|\/)conftest\.py$/;

export function walk(root) {
  const files = [];
  const links = [];
  const big = [];
  const bigSources = [];
  const unreadable = [];
  const skipped = new Set();
  const visit = (abs, rel, top) => {
    let list;
    try {
      list = readdirSync(abs, { withFileTypes: true });
    } catch (e) {
      if (top) throw e;
      unreadable.push(rel);
      return;
    }
    list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of list) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) links.push(r);
      else if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) {
          if (e.name !== '.git' && e.name !== '.phaseproof') skipped.add(e.name);
        } else visit(join(abs, e.name), r, false);
      } else if (e.isFile()) {
        try {
          const size = lstatSync(join(abs, e.name)).size;
          if (size <= MAX_BYTES) files.push({ rel: r, abs: join(abs, e.name), name: e.name });
          else if (CONFIG(e.name) && !devRequirements(e.name)) big.push(r);
          else {
            const eco = Object.keys(LANGS).find((k) => LANGS[k].test(e.name));
            if (eco && !IS_TEST.test(r)) bigSources.push({ rel: r, eco });
          }
        } catch {
          // gone between listing and stat
        }
      }
    }
  };
  visit(root, '', true);
  return { files, links, big, bigSources, unreadable, skipped: [...skipped].sort() };
}

const BINARY = 'it looks binary, or it is in an encoding that is not read (UTF-8 and UTF-16 with a byte order mark are)';

export function decode(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2, 2 + ((buf.length - 2) & ~1)).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2, 2 + ((buf.length - 2) & ~1)));
    return swapped.swap16().toString('utf16le');
  }
  return buf.toString('utf8');
}

function readText(abs) {
  let buf;
  try {
    buf = readFileSync(abs);
  } catch {
    return { error: 'the file could not be opened' };
  }
  const text = decode(buf).replace(/\r\n/g, '\n');
  return text.includes('\0') ? { error: BINARY } : { text };
}

const dirOf = (rel) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '.');
const related = (a, b) => a === b || a === '.' || b === '.' || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
const within = (dir, rel) => dir === '.' || rel.startsWith(`${dir}/`);

function importPattern(eco, pkg) {
  const imports = TABLE.imports;
  switch (eco) {
    case 'npm':
      return new RegExp(`(?:from\\s*|require\\s*\\(\\s*|import\\s*\\(?\\s*)['"]${esc(pkg)}(?:/[^'"]*)?['"]`);
    case 'pip':
      return null;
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

const pipModule = (pkg) => (TABLE.imports.pip[pkg.toLowerCase()] ?? pkg.toLowerCase().replace(/-/g, '_')).split('.')[0];

function pyClean(lines) {
  let triple = null;
  let single = null;
  return lines.map((line) => {
    let out = '';
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (triple) {
        if (line.startsWith(triple, i)) {
          triple = null;
          i += 2;
        }
      } else if (single) {
        if (c === '\\') {
          if (i === line.length - 1) return out;
          i++;
        } else if (c === single) single = null;
      } else if ((c === '"' || c === "'") && line.startsWith(c.repeat(3), i)) {
        triple = c.repeat(3);
        i += 2;
        out += '""';
      } else if (c === '"' || c === "'") {
        single = c;
        out += '""';
      } else if (c === '#') break;
      else out += c;
    }
    single = null;
    return out;
  });
}

export function pythonImports(lines) {
  const clean = pyClean(lines);
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    let text = clean[i];
    if (/^\s*from\s+[\w.]+\s+import\s*\(/.test(text) && !text.includes(')')) {
      let j = i + 1;
      while (j < clean.length && !clean[j].includes(')') && j < i + 200) text += ` ${clean[j++].trim()}`;
      if (j < clean.length) text += ` ${clean[j].trim()}`;
    }
    for (const part of text.split(';')) {
      const s = part.trim();
      const plain = /^import\s+(.+)$/.exec(s);
      if (plain) {
        for (const name of plain[1].split(',')) {
          const top = /^([A-Za-z_]\w*)/.exec(name.trim());
          if (top) out.push({ line: i + 1, top: top[1] });
        }
      } else {
        const from = /^from\s+([A-Za-z_]\w*)[\w.]*\s+import\b/.exec(s);
        if (from) out.push({ line: i + 1, top: from[1] });
      }
    }
  }
  return out;
}

const MAX_NOTES = 20;

function tidy(unread) {
  const seen = new Set();
  const counts = new Map();
  const out = [];
  for (const u of unread) {
    const key = `${u.file}\0${u.reason}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const n = counts.get(u.file) ?? 0;
    counts.set(u.file, n + 1);
    if (n < MAX_NOTES) out.push(u);
  }
  for (const [file, n] of counts) if (n > MAX_NOTES) out.push({ file, more: n - MAX_NOTES });
  return out;
}

export function scanStack(root, { stats = {} } = {}) {
  const { files, links, big, bigSources, unreadable, skipped } = walk(root);
  const unread = [
    ...big.map((file) => ({ file, reason: 'it is larger than 1 MB, so it was not read' })),
    ...bigSources.map((s) => ({ file: s.rel, reason: 'it is larger than 1 MB, so it was not checked for imports' })),
    ...unreadable.map((file) => ({ file, reason: 'the folder could not be opened' })),
  ];
  const unrecognised = [];
  const inputs = [];
  const manifests = [];
  const composes = [];
  const kubes = [];
  const helms = [];
  const specs = [];
  const envs = [];
  const sources = [];
  Object.assign(stats, { filesRead: 0, peakHeld: 0 });

  const attempt = (f, text, read) => {
    const problems = [];
    try {
      const got = read(text, problems);
      inputs.push(f.rel);
      for (const why of problems) unread.push({ file: f.rel, reason: why });
      return got;
    } catch (e) {
      if (!(e instanceof Unreadable)) throw e;
      unread.push({ file: f.rel, reason: e.message });
      return null;
    }
  };

  const linkFree = (rel) => {
    let at = root;
    for (const part of rel.split('/')) {
      at = join(at, part);
      try {
        if (lstatSync(at).isSymbolicLink()) return false;
      } catch {
        return false;
      }
    }
    try {
      const st = lstatSync(at);
      return st.isFile() && st.size <= MAX_BYTES;
    } catch {
      return false;
    }
  };
  const followIncludes = (from, includes, depth, seen) => {
    const deps = [];
    for (const inc of includes) {
      const problem = (why) => unread.push({ file: from, reason: `line ${inc.line}: ${why}` });
      const rel = posix.normalize(posix.join(dirOf(from), inc.path));
      if (ENV_FILE.test(posix.basename(rel))) {
        problem('include points at an env file, not read');
        continue;
      }
      if (inc.constraint) continue;
      if (/^(?:\/|[A-Za-z]:)/.test(inc.path) || rel === '..' || rel.startsWith('../')) problem('an included file outside the project');
      else if (depth > 5) problem('includes nested more than 5 deep');
      else if (seen.has(rel)) continue;
      else if (devRequirements(`requirements-${posix.basename(rel)}`)) continue;
      else if (!linkFree(rel)) problem('an included file that is missing, is a link, or is too large');
      else {
        seen.add(rel);
        const got = readText(join(root, ...rel.split('/')));
        if (got.error) {
          unread.push({ file: rel, reason: got.error });
          continue;
        }
        inputs.push(rel);
        const problems = [];
        const sub = readRequirements(got.text, problems);
        for (const why of problems) unread.push({ file: rel, reason: why });
        deps.push(...sub.deps.map((d) => ({ ...d, file: rel })), ...followIncludes(rel, sub.includes, depth + 1, seen));
      }
    }
    return deps;
  };

  for (const f of files) {
    const folder = dirOf(f.rel);
    const manifest = MANIFESTS.find(([re]) => re.test(f.name));
    const eco = Object.keys(LANGS).find((k) => LANGS[k].test(f.name));
    if (devRequirements(f.name)) continue;
    if (UNRECOGNISED.test(f.name)) {
      unrecognised.push(f.rel);
      continue;
    }
    if (!CONFIG(f.name)) {
      if (eco && !IS_TEST.test(f.rel)) sources.push({ rel: f.rel, abs: f.abs, eco, folder });
      continue;
    }
    if (JSON_SPEC.test(f.name)) {
      unread.push({ file: f.rel, reason: 'JSON specs are not read, only YAML ones' });
      continue;
    }
    const got = readText(f.abs);
    if (got.error) {
      unread.push({ file: f.rel, reason: got.error });
      continue;
    }
    const { text } = got;
    if (ENV_FILE.test(f.name)) envs.push({ file: f.rel, folder, keys: readEnv(text) });
    else if (manifest) {
      const read = attempt(f, text, manifest[2]);
      if (read && manifest[2] === readRequirements) read.deps = [...read.deps, ...followIncludes(f.rel, read.includes, 1, new Set([f.rel]))];
      if (read) manifests.push({ ...read, eco: manifest[1], file: f.rel, folder });
    } else if (/^(?:openapi|swagger|asyncapi)\s*:/m.test(text)) {
      const read = attempt(f, text, readSpec);
      if (read) for (const s of read) specs.push({ ...s, file: f.rel, folder });
    } else if (COMPOSE.test(f.name) || (!/^values/i.test(f.name) && /^services\s*:/m.test(text) && !/^apiVersion\s*:/m.test(text))) {
      const read = attempt(f, text, readCompose);
      if (read) composes.push({ file: f.rel, folder, services: read });
    } else if (/^values.*\.ya?ml$/i.test(f.name)) {
      const read = attempt(f, text, readHelm);
      if (read) helms.push({ file: f.rel, folder, workloads: read });
    } else if (/^apiVersion\s*:/m.test(text) && /^kind\s*:/m.test(text)) {
      if (text.includes('{{')) unread.push({ file: f.rel, reason: 'a Helm template, which needs rendering first' });
      else {
        const read = attempt(f, text, readKube);
        if (read) kubes.push({ file: f.rel, folder, workloads: read });
      }
    }
  }

  const appNames = new Set(manifests.map((m) => m.name).filter(Boolean).map(canon));
  const appFolders = new Set(manifests.map((m) => m.folder));
  const envKeys = [];
  for (const env of envs) {
    for (const { key, line } of env.keys) {
      const name = canon(key);
      if (ENV_KEY.test(key) && !GENERIC.has(name) && !appNames.has(name)) envKeys.push({ key, line, file: env.file, folder: env.folder, name, use: null });
    }
  }
  for (const m of manifests) {
    m.pending = m.deps.flatMap((d) => {
      const key = packageKey(m.eco, d.pkg);
      return key && !d.dev ? [{ dep: d, key, svc: TABLE.services[key], re: importPattern(m.eco, d.pkg), mod: m.eco === 'pip' ? pipModule(d.pkg) : null, found: null }] : [];
    });
  }

  const keyIndex = new Map();
  const unresolved = new Map();
  for (const k of envKeys) {
    keyIndex.set(k.key, [...(keyIndex.get(k.key) ?? []), k]);
    unresolved.set(k.folder, (unresolved.get(k.folder) ?? 0) + 1);
  }
  const keysAround = (rel) => {
    const parts = rel.split('/');
    let dir = '.';
    if (unresolved.get(dir) > 0) return true;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = i ? `${dir}/${parts[i]}` : parts[i];
      if (unresolved.get(dir) > 0) return true;
    }
    return false;
  };
  const ownersOf = (eco, rel) => {
    const around = manifests.filter((m) => m.eco === eco && within(m.folder, rel));
    const deepest = Math.max(-1, ...around.map((m) => m.folder.length));
    return around.filter((m) => m.folder.length === deepest);
  };
  for (const s of bigSources) for (const m of ownersOf(s.eco, s.rel)) m.unchecked = true;
  for (const src of sources) {
    const around = manifests.filter((m) => m.eco === src.eco && within(m.folder, src.rel));
    const deepest = Math.max(-1, ...around.map((m) => m.folder.length));
    const owners = around.filter((m) => m.folder.length === deepest);
    const pending = owners.flatMap((m) => m.pending).filter((p) => !p.found);
    const rails = src.eco === 'gem' && /(?:^|\/)config\/application\.rb$/.test(src.rel) && owners.some((m) => !m.rails);
    if (!pending.length && !rails && !keysAround(src.rel)) continue;
    const got = readText(src.abs);
    if (got.error) {
      unread.push({ file: src.rel, reason: got.error });
      for (const m of owners) m.unchecked = true;
      continue;
    }
    stats.filesRead++;
    stats.peakHeld = 1;
    const lines = got.text.split('\n');
    const imported = src.eco === 'pip' ? pythonImports(lines) : null;
    for (const p of pending) {
      const at = imported ? (imported.find((s) => s.top === p.mod)?.line ?? 0) : lines.findIndex((text) => p.re.test(text)) + 1;
      if (at) p.found = { file: src.rel, line: at };
    }
    lines.forEach((text, i) => {
      for (const word of text.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) {
        for (const k of keyIndex.get(word) ?? []) {
          if (k.use || !within(k.folder, src.rel)) continue;
          k.use = { file: src.rel, line: i + 1 };
          unresolved.set(k.folder, unresolved.get(k.folder) - 1);
        }
      }
      if (rails && /^\s*Bundler\.require\b/.test(text)) for (const m of owners) m.rails ??= { file: src.rel, line: i + 1 };
    });
  }
  for (const m of manifests) {
    if (m.rails) for (const p of m.pending) if (!p.found && !p.dep.noRequire) p.found = { ...m.rails, note: 'Bundler.require' };
  }

  const entries = new Map();
  const built = [];
  const ownerFolder = (dir) => manifests.filter((m) => m.folder === '.' || dir === m.folder || dir.startsWith(`${m.folder}/`)).map((m) => m.folder).sort((a, b) => b.length - a.length)[0] ?? '.';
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
    if (!DEPLOY.has(ev.type) && !within(e.folder, ev.file) && !(ev.root && within(e.folder, ev.root))) return false;
    if (!e.evidence.some((x) => x.type === ev.type && x.file === ev.file && x.line === ev.line)) e.evidence.push(ev);
    return true;
  };
  const kindOf = (name) => TABLE.services[name]?.kind;
  const attach = (name, folder, evidence, { kind, rank, display, service, create = true } = {}) => {
    const targets = find(name, folder);
    if (!targets.length && create) targets.push(make(name, folder));
    for (const e of targets) {
      raise(e, kindOf(name) ?? kind, kindOf(name) ? KNOWN : (rank ?? GUESS));
      if (display) e.display = display;
      if (service) e.service = service;
      for (const ev of evidence) add(e, ev);
    }
    return targets;
  };

  const unusedCandidates = [];
  const notChecked = [];
  for (const m of manifests) {
    for (const p of m.pending) {
      if (!p.found || p.svc.kind === 'http') {
        if (!p.found && !(p.dep.file && !within(m.folder, p.dep.file))) (m.unchecked ? notChecked : unusedCandidates).push({ package: p.dep.pkg, key: p.key, kind: p.svc.kind, folder: m.folder, file: p.dep.file ?? m.file, line: p.dep.line });
        continue;
      }
      const e = make(p.key, m.folder);
      raise(e, p.svc.kind, KNOWN);
      add(e, { type: 'package', file: p.dep.file ?? m.file, line: p.dep.line, note: p.dep.pkg, ...(p.dep.file && !within(m.folder, p.dep.file) ? { root: m.file } : {}) });
      add(e, { type: 'import', file: p.found.file, line: p.found.line, ...(p.found.note ? { note: p.found.note } : {}) });
      if (p.svc.sdk) e.sdk = p.dep.pkg;
    }
  }

  const envStems = new Set(envKeys.map((k) => k.name));
  const deploy = (type, file, dir, w, own) => {
    const folder = ownerFolder(dir);
    const image = String(w.image ?? '').replace(/^\$\{[A-Za-z_]\w*:?-(.+)\}$/, '$1') || undefined;
    const infra = serviceOfImage(image);
    const name = canon(w.name);
    const ev = { type, file, line: w.imageLine ?? w.line, note: image };
    const service = { name: w.name, ...(image ? { image } : {}), ...(w.ports?.length ? { ports: w.ports } : {}) };
    if (infra && TABLE.services[infra].kind !== 'http') attach(infra, folder, [ev], { service });
    else if (own) attach(name, folder, [{ ...ev, line: w.line }], { kind: 'own service', rank: OWN, display: w.name, service });
  };
  for (const c of composes) {
    for (const s of c.services) {
      if (s.build) {
        const context = posix.normalize(posix.join(c.folder === '.' ? '' : c.folder, s.build.context)) || '.';
        const app = appFolders.has(context) || appNames.has(canon(s.name));
        built.push({ service: s.name, file: c.file, line: s.line, context, app });
        deploy('compose', c.file, c.folder, { ...s, image: undefined }, !app);
      } else deploy('compose', c.file, c.folder, s, false);
    }
  }
  for (const k of kubes) for (const w of k.workloads) deploy('kubernetes', k.file, k.folder, w, !appNames.has(canon(w.name)) && envStems.has(canon(w.name)));
  for (const h of helms) for (const w of h.workloads) deploy('helm', h.file, h.folder, w, !appNames.has(canon(w.name)) && envStems.has(canon(w.name)));

  const confirmed = new Set();
  const withEnv = (k) => [{ type: 'env', file: k.file, line: k.line, note: k.key }, ...(k.use ? [{ type: 'key-use', file: k.use.file, line: k.use.line, note: k.key }] : [])];
  for (const k of envKeys) {
    const [envEvidence, ...rest] = withEnv(k);
    for (const e of find(k.name, k.folder)) {
      if (!add(e, envEvidence)) continue;
      confirmed.add(k);
      for (const ev of rest) add(e, ev);
    }
  }

  const unmatchedSpecs = [];
  for (const s of specs) {
    const ev = { type: 'spec', file: s.file, line: s.titleLine, note: s.title };
    if (s.type === 'openapi') {
      const name = canon(s.title);
      const targets = find(name, s.folder).filter((e) => add(e, ev));
      if (!targets.length && ![...entries.values()].some((e) => e.canon === name)) {
        for (const k of envKeys.filter((x) => x.name === name && !confirmed.has(x) && within(x.folder, s.file))) {
          for (const e of attach(name, k.folder, withEnv(k))) {
            confirmed.add(k);
            if (add(e, ev) && !targets.includes(e)) targets.push(e);
          }
        }
      }
      if (!targets.length) unmatchedSpecs.push({ file: s.file, title: s.title, type: s.type, operations: s.operations.map((o) => o.op) });
      for (const e of targets) {
        add(e, ev);
        e.operations = s.operations.map((o) => ({ op: o.op, file: s.file, line: o.line }));
        e.contract = { source: 'spec', file: s.file };
      }
    } else {
      const broker = ALIAS.get(s.protocol) ?? ALIAS.get(s.protocol.replace(/s$/, ''));
      const brokers = broker ? find(broker, s.folder).filter((b) => within(b.folder, s.file)) : [];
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

  const candidates = envKeys.filter((k) => !confirmed.has(k)).map((k) => ({ name: k.name, kind: kindOf(k.name) ?? 'outside API', key: k.key, folder: k.folder, file: k.file, line: k.line, ...(k.use ? { use: k.use } : {}) }));

  const unused = [];
  for (const u of unusedCandidates) {
    const targets = u.kind === 'http' ? [] : find(u.key, u.folder).filter((e) => e.folder === u.folder);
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
  candidates.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);

  return {
    version: 1,
    note: 'Phase 07 and later read entries[] only. candidates[] are guesses from env key names and are not dependencies.',
    entries: list,
    candidates,
    unused,
    notChecked: notChecked.map((u) => ({ package: u.package, kind: u.kind, name: u.key, folder: u.folder, file: u.file, line: u.line })),
    built,
    specs: unmatchedSpecs,
    unread: tidy(unread),
    links,
    skipped,
    unrecognised,
    inputs: [...new Set(inputs)].sort(),
  };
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
  if (result.candidates.length) {
    out.push('possible, from env key names only (not dependencies until something else agrees)');
    for (const c of result.candidates) out.push(`  ${c.name}  ${c.folder}  ${c.file}:${c.line}`);
  }
  if (result.unused.length) {
    out.push('installed, not used (no import line found)');
    for (const u of result.unused) out.push(`  ${u.package}  ${u.kind}: ${u.name}  ${u.folder}  ${u.file}:${u.line}`);
  }
  if (result.notChecked.length) {
    out.push('not checked (a source file that could import them was too large or could not be read)');
    for (const u of result.notChecked) out.push(`  ${u.package}  ${u.kind}: ${u.name}  ${u.folder}  ${u.file}:${u.line}`);
  }
  if (result.specs.length) {
    out.push("specs that match no dependency (they may describe this project's own API)");
    for (const s of result.specs) out.push(`  ${s.file}  ${s.title}`);
  }
  for (const u of result.unread) out.push(u.more ? `and ${u.more} more problems in ${u.file}` : `could not read ${u.file}: ${u.reason}`);
  for (const f of result.unrecognised) out.push(`manifest not recognised: ${f}`);
  for (const f of result.links) out.push(`skipped a link: ${f}`);
  if (result.skipped.length) out.push(`folders skipped by name: ${result.skipped.join(', ')}`);
  return out.join('\n');
}

export function staleStack(root) {
  const file = ppPath(root, 'stack.json');
  const out = { damaged: false, changed: [], deleted: [] };
  let at;
  try {
    at = statSync(file).mtimeMs;
  } catch {
    return out;
  }
  const saved = readJson(file, null);
  const ok = (p) => typeof p === 'string' && p && !p.startsWith('/') && !/^[A-Za-z]:/.test(p) && !p.split(/[\\/]/).includes('..');
  if (!saved || !Array.isArray(saved.inputs) || !saved.inputs.every(ok)) return { ...out, damaged: true };
  const changed = [];
  for (const rel of saved.inputs) {
    try {
      const time = statSync(join(root, rel)).mtimeMs;
      if (time > at) changed.push({ rel, time });
    } catch {
      out.deleted.push(rel);
    }
  }
  out.changed = changed.sort((a, b) => b.time - a.time).map((f) => f.rel);
  return out;
}
