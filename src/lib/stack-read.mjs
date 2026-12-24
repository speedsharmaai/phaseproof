import { Unreadable, entry, items, parseDocs, scalar, value } from '../stack/index.ts';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
export { esc };

const note = (problems, line, why) => {
  const msg = `line ${line}: ${why}`;
  if (problems) problems.push(msg);
  else throw new Unreadable(msg);
};

function* nodes(text, problems) {
  for (const { node, error } of parseDocs(text)) {
    if (!error) {
      if (node) yield node;
    } else if (problems) problems.push(error);
    else throw new Unreadable(error);
  }
}

export function readCompose(text, problems) {
  const out = [];
  for (const root of nodes(text, problems)) {
    const services = value(root, 'services');
    if (services && !services.entries) note(problems, entry(root, 'services').line, 'services is not a map of names');
    for (const { key, line, value: svc } of services?.entries ?? []) {
      const image = entry(svc, 'image');
      const build = entry(svc, 'build');
      const dep = value(svc, 'depends_on');
      out.push({
        name: key,
        line,
        image: scalar(image?.value),
        imageLine: image?.line,
        build: build ? { context: scalar(build.value) || scalar(value(build.value, 'context')) || '.', line: build.line } : null,
        depends: dep?.list ? dep.list.map(scalar) : (dep?.entries ?? []).map((e) => e.key),
        ports: items(value(svc, 'ports')).map(scalar),
      });
    }
  }
  return out;
}

const WORKLOADS = /^(Deployment|StatefulSet|DaemonSet|Job|CronJob)$/;

export function readKube(text, problems) {
  const out = [];
  for (const node of nodes(text, problems)) {
    const kind = scalar(value(node, 'kind'));
    if (!WORKLOADS.test(kind ?? '')) continue;
    const name = entry(value(node, 'metadata'), 'name');
    const spec = value(node, 'spec');
    const pod = value(value(value(value(spec, 'jobTemplate'), 'spec'), 'template'), 'spec') ?? value(value(spec, 'template'), 'spec');
    for (const c of items(value(pod, 'containers'))) {
      const image = entry(c, 'image');
      if (name && image) out.push({ name: scalar(name.value), line: name.line, image: scalar(image.value), imageLine: image.line, kind });
    }
  }
  return out;
}

export function readHelm(text, problems) {
  const out = [];
  for (const root of nodes(text, problems)) {
    for (const { key, line, value: v } of root.entries ?? []) {
      const image = entry(v, 'image');
      if (!image || scalar(value(v, 'enabled')) === 'false') continue;
      const repo = scalar(image.value) ?? scalar(value(image.value, 'repository'));
      if (repo) out.push({ name: key, line, image: repo, imageLine: entry(image.value, 'repository')?.line ?? image.line });
    }
  }
  return out;
}

const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

export function readSpec(text, problems) {
  const out = [];
  for (const root of nodes(text, problems)) {
    if (!entry(root, 'openapi') && !entry(root, 'swagger') && !entry(root, 'asyncapi')) continue;
    const info = entry(root, 'info');
    const title = entry(info?.value, 'title');
    const base = { title: scalar(title?.value) ?? '', titleLine: title?.line ?? info?.line ?? 1 };
    if (entry(root, 'asyncapi')) {
      const server = value(root, 'servers')?.entries?.[0];
      const channels = (value(root, 'channels')?.entries ?? []).map((c) => ({
        name: c.key,
        line: c.line,
        operations: (c.value.entries ?? []).filter((e) => e.key === 'publish' || e.key === 'subscribe').map((e) => ({ op: `${e.key} ${scalar(value(e.value, 'operationId')) ?? ''}`.trim(), line: e.line })),
      }));
      out.push({ ...base, type: 'asyncapi', protocol: (scalar(value(server?.value, 'protocol')) ?? '').toLowerCase(), channels });
      continue;
    }
    const operations = [];
    for (const p of value(root, 'paths')?.entries ?? []) {
      for (const m of p.value.entries ?? []) if (METHODS.has(m.key)) operations.push({ op: `${m.key.toUpperCase()} ${p.key}`, line: m.line });
    }
    out.push({ ...base, type: 'openapi', operations });
  }
  return out;
}

export function readEnv(text) {
  const keys = [];
  let open = null;
  text.split('\n').forEach((line, i) => {
    if (open) {
      if (new RegExp(`(?<!\\\\)${open}`).test(line)) open = null;
      return;
    }
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(["'`]?)/.exec(line);
    if (!m) return;
    keys.push({ key: m[1], line: i + 1 });
    if (m[2] && !new RegExp(`(?<!\\\\)${m[2]}`).test(line.slice(m[0].length))) open = m[2];
  });
  return keys;
}

function jsonLines(text) {
  const sections = new Map();
  const path = [];
  let line = 1;
  let pending = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    else if (c === '{' || c === '[') {
      path.push(c === '{' ? pending : null);
      pending = null;
    } else if (c === '}' || c === ']') path.pop();
    else if (c === '"') {
      const start = line;
      let s = '';
      for (i++; i < text.length && text[i] !== '"'; i++) {
        if (text[i] === '\\') s += text[++i];
        else s += text[i];
        if (text[i] === '\n') line++;
      }
      let j = i + 1;
      while (/\s/.test(text[j] ?? '')) j++;
      if (text[j] !== ':') continue;
      pending = s;
      if (path.length === 1) sections.set(s, sections.get(s) ?? { line: start, keys: new Map() });
      else if (path.length === 2 && path[1] !== null && sections.has(path[1]) && !sections.get(path[1]).keys.has(s)) sections.get(path[1]).keys.set(s, start);
    }
  }
  return sections;
}

function jsonManifest(text, sections) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Unreadable('not valid JSON');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Unreadable('not a JSON object');
  const where = jsonLines(text);
  const deps = [];
  const named = new Set();
  for (const s of sections) {
    if (json[s] !== undefined && (!json[s] || typeof json[s] !== 'object' || Array.isArray(json[s]))) throw new Unreadable(`${s} is not an object of names and versions`);
    const block = json[s] ?? {};
    for (const pkg of Object.keys(block)) {
      if (!named.has(pkg) && named.add(pkg)) deps.push({ pkg, line: where.get(s)?.keys.get(pkg) ?? where.get(s)?.line ?? 1 });
    }
  }
  return { name: typeof json.name === 'string' ? json.name : null, deps };
}

const isNameChar = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '.' || c === '_' || c === '-';
const isBlank = (c) => c === ' ' || c === '\t' || c === '\r' || c === '\n';

function pipName(s) {
  if (!s || !isNameChar(s[0]) || s[0] === '.' || s[0] === '_' || s[0] === '-') return null;
  let i = 1;
  while (i < s.length && isNameChar(s[i])) i++;
  const pkg = s.slice(0, i);
  while (isBlank(s[i])) i++;
  if (s[i] === '[') {
    const close = s.indexOf(']', i);
    if (close < 0) return null;
    i = close + 1;
    while (isBlank(s[i])) i++;
  }
  return i >= s.length || s[i] === ';' || s[i] === '@' || s[i] === '(' || '<>=!~'.includes(s[i]) ? pkg : null;
}

function quotedStrings(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '"' && c !== "'") continue;
    let j = i + 1;
    let text = '';
    while (j < s.length && s[j] !== c) {
      if (c === '"' && s[j] === '\\') j++;
      text += s[j] ?? '';
      j++;
    }
    if (j >= s.length) break;
    out.push(text);
    i = j;
  }
  return out;
}

function tableHead(line) {
  let a = 0;
  while (line[a] === '[') a++;
  let b = line.length;
  while (b > a && line[b - 1] === ']') b--;
  if (a === 0 || b === line.length) return null;
  const mid = line.slice(a, b).trim();
  return mid && !mid.includes(']') ? mid : null;
}

const EGG = /[#&]egg=([A-Za-z0-9][A-Za-z0-9._-]*)/;

export function readRequirements(text, problems) {
  const deps = [];
  const includes = [];
  text.split('\n').forEach((raw, i) => {
    let line = raw.replace(/\s#.*$/, '').trim();
    const inc = /^(?:-r|--requirement)[\s=]*(\S+)/.exec(line);
    if (inc) includes.push({ path: inc[1], line: i + 1 });
    const con = /^(?:-c|--constraint)[\s=]*(\S+)/.exec(line);
    if (con) includes.push({ path: con[1], line: i + 1, constraint: true });
    line = line.replace(/^(?:-e|--editable)[\s=]+/, (m) => (line.length > m.length ? '' : m));
    const editable = line !== raw.replace(/\s#.*$/, '').trim();
    if (!line || line.startsWith('#') || (line.startsWith('-') && !editable) || /extra\s*==/.test(line)) return;
    if (/^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|git\+|file:|\.{0,2}\/|\.$)/.test(line)) {
      const egg = EGG.exec(raw.trim());
      if (egg) deps.push({ pkg: egg[1], line: i + 1 });
      else note(problems, i + 1, 'a URL or path requirement');
      return;
    }
    const pkg = pipName(line);
    if (pkg) deps.push({ pkg, line: i + 1 });
  });
  return { name: null, deps, includes };
}

function bracketDepth(s) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '[') depth++;
    else if (c === ']') depth--;
  }
  return depth;
}

export function readPyproject(text, problems) {
  const deps = [];
  let name = null;
  let table = '';
  let open = false;
  let depth = 0;
  const quoted = (s, i) => {
    for (const text of quotedStrings(s)) {
      const pkg = pipName(text.trim());
      if (/extra\s*==/.test(text)) continue;
      if (pkg) deps.push({ pkg, line: i + 1 });
      else note(problems, i + 1, 'a dependency this reader cannot parse');
    }
  };
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/(^|\s)#.*$/, '').trim();
    if (open) {
      quoted(line, i);
      depth += bracketDepth(line);
      open = depth > 0;
      return;
    }
    const head = tableHead(line);
    if (head) {
      table = head;
      if (/^tool\.poetry\.dependencies\./.test(table)) note(problems, i + 1, 'a dependency written as its own table, which this reader does not read');
    }
    else if (table === 'project' && /^dependencies\s*=/.test(line)) {
      if (!line.includes('[')) throw new Unreadable(`line ${i + 1}: dependencies that are not a list`);
      quoted(line.slice(line.indexOf('[')), i);
      depth = bracketDepth(line.slice(line.indexOf('[')));
      open = depth > 0;
    } else if (table === 'tool.poetry.dependencies' && line) {
      const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(line);
      if (!m) note(problems, i + 1, 'a dependency line this reader cannot parse');
      else if (m[1].toLowerCase() !== 'python' && !/\boptional\s*=\s*true\b/.test(line)) deps.push({ pkg: m[1], line: i + 1 });
    }
    const n = /^name\s*=\s*["']([^"']+)["']/.exec(line);
    if (n && (table === 'project' || table === 'tool.poetry')) name = n[1];
  });
  return { name, deps };
}

export function readGoMod(text, problems) {
  const deps = [];
  let name = null;
  let block = false;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    const mod = /^module\s+(\S+)/.exec(line);
    if (mod) name = mod[1];
    if (/^require\s*\($/.test(line)) block = true;
    else if (block && line === ')') block = false;
    else {
      const m = (block ? /^(\S+)\s+v\S+/ : /^require\s+(\S+)\s+v\S+/).exec(line);
      if (m && !/\/\/\s*indirect/.test(line)) deps.push({ pkg: m[1], line: i + 1 });
      else if (!m && block && line && !line.startsWith('//')) note(problems, i + 1, 'a require line this reader cannot parse');
    }
  });
  return { name, deps };
}

const POM_LEAVES = new Set(['groupId', 'artifactId', 'scope', 'optional']);

export function readPom(text, problems) {
  const open = [];
  const deps = [];
  let name = null;
  let line = 1;
  let dep = null;
  let leaf = null;
  const unclosed = () => new Unreadable('an XML element or comment that is never closed');
  const newlines = (from, to) => {
    for (let k = from; k < to; k++) if (text.charCodeAt(k) === 10) line++;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') {
      line++;
      continue;
    }
    if (c !== '<') continue;
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      if (end < 0) throw unclosed();
      if (leaf) {
        leaf.text += text.slice(leaf.from, i);
        leaf.from = end + 3;
      }
      newlines(i, end);
      i = end + 2;
      continue;
    }
    if (text.startsWith('<![CDATA[', i)) {
      const end = text.indexOf(']]>', i);
      if (end < 0) throw unclosed();
      if (leaf) {
        leaf.text += text.slice(leaf.from, i) + text.slice(i + 9, end);
        leaf.from = end + 3;
      }
      newlines(i, end);
      i = end + 2;
      continue;
    }
    if (leaf) {
      leaf.value = (leaf.text + text.slice(leaf.from, i)).trim();
      if (dep) dep[leaf.name] = leaf.value;
      else if (leaf.name === 'artifactId' && open.length === 2 && open[0] === 'project') name ??= leaf.value;
      leaf = null;
    }
    const gt = text.indexOf('>', i);
    if (gt < 0) throw unclosed();
    const tagLine = line;
    newlines(i, gt);
    const inner = text.slice(i + 1, gt);
    i = gt;
    if (inner[0] === '?' || inner[0] === '!') continue;
    if (inner[0] === '/') {
      const closing = inner.slice(1).trim();
      if (open.length === 0 || open[open.length - 1] !== closing) throw new Unreadable('XML elements closed out of order');
      if (dep && open.length === 3 && closing === 'dependency') {
        const { groupId, artifactId, scope, optional } = dep;
        if (!groupId || !artifactId) note(problems, dep.line, 'a dependency without a group and an artifact');
        else if (!((scope && scope !== 'compile' && scope !== 'runtime') || optional === 'true')) deps.push({ pkg: `${groupId}:${artifactId}`, line: dep.artifactLine });
        dep = null;
      }
      open.pop();
      continue;
    }
    let end = 0;
    while (end < inner.length && !isSpace(inner[end]) && inner[end] !== '/') end++;
    const tag = inner.slice(0, end);
    if (inner.endsWith('/')) continue;
    open.push(tag);
    if (open.length === 3 && open[0] === 'project' && open[1] === 'dependencies' && tag === 'dependency') dep = { line: tagLine };
    else if (dep && open.length === 4 && POM_LEAVES.has(tag)) {
      leaf = { name: tag, from: gt + 1, text: '' };
      if (tag === 'artifactId') dep.artifactLine = line;
    } else if (!dep && open.length === 2 && open[0] === 'project' && tag === 'artifactId') leaf = { name: tag, from: gt + 1, text: '' };
  }
  if (open.length) throw unclosed();
  return { name, deps };
}

const GRADLE_RUNTIME = /^["']?(?:implementation|api|runtimeOnly|compile|runtime)["']?\b/;
const isSpace = (c) => c === ' ' || c === '\t' || c === '\r' || c === '\n';
const isWord = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_';

function wordBefore(text, at) {
  let j = at - 1;
  let steps = 0;
  while (j >= 0 && isSpace(text[j]) && steps++ < 200) j--;
  if (text[j] === ')') {
    let depth = 0;
    while (j >= 0 && steps++ < 400) {
      if (text[j] === ')') depth++;
      else if (text[j] === '(' && --depth === 0) {
        j--;
        break;
      }
      j--;
    }
    while (j >= 0 && isSpace(text[j]) && steps++ < 600) j--;
  }
  const end = j;
  while (j >= 0 && isWord(text[j]) && end - j < 64) j--;
  return text.slice(j + 1, end + 1);
}

export function readGradle(text, problems) {
  const deps = [];
  const stack = [];
  let line = 1;
  let start = true;
  const runtime = () => (stack.length === 1 && stack[0] === 'dependencies') || (stack.length === 2 && (stack[0] === 'allprojects' || stack[0] === 'subprojects') && stack[1] === 'dependencies');
  const statement = (at) => {
    if (!runtime()) return;
    const seg = text.slice(at, at + 300).split('\n')[0].split('//')[0].split('/*')[0];
    if (!GRADLE_RUNTIME.test(seg)) return;
    const m = /["']([\w.-]+:[\w.-]+)(?::[^"']*)?["']/.exec(seg.replace(GRADLE_RUNTIME, ''));
    if (m) deps.push({ pkg: m[1], line });
    else if (/\blibs\./.test(seg)) note(problems, line, 'version catalog not read');
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') {
      line++;
      start = true;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i + 1 < text.length && text[i + 1] !== '\n') i++;
    } else if (c === '/' && text[i + 1] === '*') {
      for (i += 2; i < text.length && !(text[i] === '*' && text[i + 1] === '/'); i++) if (text[i] === '\n') line++;
      i++;
    } else if (!isSpace(c)) {
      if (start) {
        start = false;
        statement(i);
      }
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
        i = Math.min(j, text.length - 1);
        if (text[i] === '\n') i--;
      } else if (c === '{') {
        stack.push(wordBefore(text, i));
        start = true;
      } else if (c === '}') {
        stack.pop();
        start = true;
      } else if (c === ';') start = true;
    }
  }
  return { name: null, deps };
}

const GROUP_KEY = /(?:^|[\s,({])[:"']?groups?["']?\s*(?:=>|:(?!:))/;

function groupNames(line) {
  const s = line.trim();
  if (!s.startsWith('group') || isWord(s[5] ?? ' ')) return null;
  let rest = s.slice(5).trimEnd();
  if (!rest.endsWith('do') || isWord(rest[rest.length - 3] ?? ' ')) return null;
  rest = rest.slice(0, -2).trim();
  if (rest.startsWith('(')) rest = rest.slice(1).trim();
  return rest.endsWith(')') ? rest.slice(0, -1) : rest;
}

function gemLine(line) {
  const s = line.trimStart();
  if (!s.startsWith('gem') || isWord(s[3] ?? ' ')) return null;
  let i = 3;
  while (isSpace(s[i])) i++;
  if (s[i] === '(') {
    i++;
    while (isSpace(s[i])) i++;
  }
  const q = s[i];
  if (q !== '"' && q !== "'") return null;
  const end = s.indexOf(q, i + 1);
  const pkg = end < 0 ? '' : s.slice(i + 1, end);
  return pkg && !pkg.includes('"') && !pkg.includes("'") ? { pkg, rest: s.slice(end + 1) } : null;
}

export function readGemfile(text) {
  const deps = [];
  const groups = [];
  let nonRuntime = 0;
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\s#.*$/, '');
    const indent = line.length - line.trimStart().length;
    const names = groupNames(line);
    if (names !== null) {
      const runtime = /\bdefault\b/.test(names);
      groups.push({ indent, runtime });
      if (!runtime) nonRuntime++;
    } else if (line.trimStart().startsWith('end') && !isWord(line.trimStart()[3] ?? ' ') && groups.length && groups[groups.length - 1].indent === indent) {
      if (!groups.pop().runtime) nonRuntime--;
    }
    const gem = gemLine(line);
    if (!gem) return;
    const dev = (GROUP_KEY.test(gem.rest) && !/\bdefault\b/.test(gem.rest)) || nonRuntime > 0;
    deps.push({ pkg: gem.pkg, line: i + 1, dev, noRequire: /\brequire:\s*false\b|:require\s*=>\s*false\b/.test(gem.rest) });
  });
  return { name: null, deps };
}

export const readNpm = (text) => jsonManifest(text, ['dependencies']);
export function readComposer(text) {
  const got = jsonManifest(text, ['require']);
  return { ...got, deps: got.deps.filter((d) => d.pkg !== 'php' && !d.pkg.startsWith('ext-')) };
}
