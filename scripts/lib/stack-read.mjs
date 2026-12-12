import { Unreadable, entry, items, parseDocs, parseYaml, scalar, value } from './stack-yaml.mjs';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
export { esc };

export function readCompose(text) {
  const services = value(parseYaml(text), 'services');
  return (services?.entries ?? []).map(({ key, line, value: svc }) => {
    const image = entry(svc, 'image');
    const build = entry(svc, 'build');
    const dep = value(svc, 'depends_on');
    return {
      name: key,
      line,
      image: scalar(image?.value),
      imageLine: image?.line,
      build: build ? { context: scalar(build.value) || scalar(value(build.value, 'context')) || '.', line: build.line } : null,
      depends: dep?.list ? dep.list.map(scalar) : (dep?.entries ?? []).map((e) => e.key),
      ports: items(value(svc, 'ports')).map(scalar),
    };
  });
}

const WORKLOADS = /^(Deployment|StatefulSet|DaemonSet|Job|CronJob)$/;

export function readKube(text) {
  const out = [];
  const problems = [];
  for (const { node, error } of parseDocs(text)) {
    if (error) {
      problems.push(error);
      continue;
    }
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
  if (problems.length && !out.length) throw new Unreadable(problems[0]);
  return out;
}

export function readHelm(text) {
  const root = parseYaml(text);
  const out = [];
  for (const { key, line, value: v } of root?.entries ?? []) {
    const image = entry(v, 'image');
    if (!image || scalar(value(v, 'enabled')) === 'false') continue;
    const repo = scalar(image.value) ?? scalar(value(image.value, 'repository'));
    if (repo) out.push({ name: key, line, image: repo, imageLine: entry(image.value, 'repository')?.line ?? image.line });
  }
  return out;
}

const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

export function readSpec(text) {
  const root = parseYaml(text);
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
    return { ...base, type: 'asyncapi', protocol: (scalar(value(server?.value, 'protocol')) ?? '').toLowerCase(), channels };
  }
  const operations = [];
  for (const p of value(root, 'paths')?.entries ?? []) {
    for (const m of p.value.entries ?? []) if (METHODS.has(m.key)) operations.push({ op: `${m.key.toUpperCase()} ${p.key}`, line: m.line });
  }
  return { ...base, type: 'openapi', operations };
}

export function readEnv(text) {
  const keys = [];
  text.split('\n').forEach((line, i) => {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (m) keys.push({ key: m[1], line: i + 1 });
  });
  return keys;
}

function jsonManifest(text, sections) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Unreadable('not valid JSON');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Unreadable('not a JSON object');
  const lines = text.split('\n');
  const deps = [];
  for (const s of sections) {
    const block = json[s] && typeof json[s] === 'object' ? json[s] : {};
    for (const pkg of Object.keys(block)) {
      const re = new RegExp(`^\\s*"${esc(pkg)}"\\s*:`);
      const at = lines.findIndex((l) => re.test(l));
      if (!deps.some((d) => d.pkg === pkg)) deps.push({ pkg, line: at < 0 ? 1 : at + 1 });
    }
  }
  return { name: typeof json.name === 'string' ? json.name : null, deps };
}

const PIP_NAME = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(?:[<>=!~]=?|;|@|$)/;

export function readRequirements(text) {
  const deps = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\s#.*$/, '').trim();
    const m = line && !line.startsWith('-') && !line.startsWith('#') ? PIP_NAME.exec(line) : null;
    if (m) deps.push({ pkg: m[1], line: i + 1 });
  });
  return { name: null, deps };
}

export function readPyproject(text) {
  const deps = [];
  let name = null;
  let table = '';
  let open = false;
  const quoted = (s, i) => {
    for (const m of s.matchAll(/["']([^"']+)["']/g)) {
      const d = PIP_NAME.exec(m[1].trim());
      if (d) deps.push({ pkg: d[1], line: i + 1 });
    }
  };
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (open) {
      quoted(line, i);
      open = !line.includes(']');
      return;
    }
    const head = /^\[+\s*([^\]]+?)\s*\]+$/.exec(line);
    if (head) table = head[1];
    else if (table === 'project' && /^dependencies\s*=/.test(line)) {
      if (!line.includes('[')) throw new Unreadable(`line ${i + 1}: dependencies that are not a list`);
      quoted(line.slice(line.indexOf('[')), i);
      open = !line.includes(']');
    } else if (/^tool\.poetry(\.group\.[\w-]+)?\.dependencies$/.test(table)) {
      const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(line);
      if (m && m[1].toLowerCase() !== 'python') deps.push({ pkg: m[1], line: i + 1 });
    }
    const n = /^name\s*=\s*["']([^"']+)["']/.exec(line);
    if (n && (table === 'project' || table === 'tool.poetry')) name = n[1];
  });
  return { name, deps };
}

export function readGoMod(text) {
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
    }
  });
  return { name, deps };
}

export function readPom(text) {
  const clean = text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ''));
  const deps = [];
  for (const m of clean.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
    const group = /<groupId>\s*([^<\s]+)\s*<\/groupId>/.exec(m[1]);
    const artifact = /<artifactId>\s*([^<\s]+)\s*<\/artifactId>/.exec(m[1]);
    if (!group || !artifact || /<scope>\s*test\s*<\/scope>/.test(m[1])) continue;
    const at = m.index + m[0].indexOf(artifact[0]);
    deps.push({ pkg: `${group[1]}:${artifact[1]}`, line: clean.slice(0, at).split('\n').length });
  }
  return { name: /<artifactId>\s*([^<\s]+)\s*<\/artifactId>/.exec(clean.replace(/<dependencies>[\s\S]*<\/dependencies>/g, ''))?.[1] ?? null, deps };
}

export function readGradle(text) {
  const deps = [];
  text.split('\n').forEach((line, i) => {
    if (!/^\s*(?:implementation|api|compileOnly|runtimeOnly|annotationProcessor|kapt|compile)\b/.test(line)) return;
    const m = /["']([\w.-]+:[\w.-]+)(?::[^"']*)?["']/.exec(line);
    if (m) deps.push({ pkg: m[1], line: i + 1 });
  });
  return { name: null, deps };
}

export function readGemfile(text) {
  const deps = [];
  text.split('\n').forEach((line, i) => {
    const m = /^\s*gem\s+["']([^"']+)["']/.exec(line);
    if (m) deps.push({ pkg: m[1], line: i + 1 });
  });
  return { name: null, deps };
}

export const readNpm = (text) => jsonManifest(text, ['dependencies', 'optionalDependencies']);
export const readComposer = (text) => jsonManifest(text, ['require']);
