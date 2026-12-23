import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];
export const SECRET_KEY = /(?:secret|token|password|passwd|authorization|api[-_]?key|credential|signature|cookie|session)/i;
const SECRET_VALUE = /^(?:(?:Bearer|Basic)\s+\S+|(?:sk|pk|rk|ghp|gho|xox[abps])[-_][\w-]{8,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)$/;
export const REDACTED = '<redacted>';

export class SpecError extends Error {}

function scalar(raw) {
  const t = raw.trim();
  if (/^["']/.test(t)) {
    if (t.length < 2 || t.at(-1) !== t[0]) throw new SpecError(`a quote that is never closed: ${t}`);
    return t[0] === '"' ? JSON.parse(t.replace(/\\(?!["\\/bfnrtu])/g, '\\\\')) : t.slice(1, -1).replaceAll("''", "'");
  }
  if (/^[|>&*!%@`]/.test(t)) throw new SpecError('block text, anchors and tags are not read; give the spec as JSON');
  if (t === 'true' || t === 'false') return t === 'true';
  if (t === 'null' || t === '~' || t === '') return null;
  return /^-?\d+(?:\.\d+)?$/.test(t) ? Number(t) : t;
}

function flow(text) {
  let i = 0;
  const skip = () => {
    while (text[i] === ' ') i++;
  };
  const word = (stops) => {
    const start = i;
    if (text[i] === '"' || text[i] === "'") {
      const q = text[i++];
      while (i < text.length && text[i] !== q) i += text[i] === '\\' && q === '"' ? 2 : 1;
      i++;
    } else while (i < text.length && !stops.includes(text[i])) i++;
    return text.slice(start, i);
  };
  const value = () => {
    skip();
    if (text[i] === '[' || text[i] === '{') {
      const list = text[i++] === '[';
      const out = list ? [] : {};
      for (;;) {
        skip();
        if (text[i] === (list ? ']' : '}')) return i++, out;
        if (i >= text.length) throw new SpecError(`a ${list ? '[' : '{'} that is never closed`);
        if (list) out.push(value());
        else {
          const key = scalar(word(':'));
          i++;
          out[key] = value();
        }
        skip();
        if (text[i] === ',') i++;
      }
    }
    return scalar(word(',]}'));
  };
  const v = value();
  skip();
  if (i < text.length) throw new SpecError(`unexpected text after a value: ${text.slice(i)}`);
  return v;
}

const inline = (t) => (/^[[{]/.test(t) ? flow(t) : scalar(t));

export function parseSpec(text) {
  const clean = text.replace(/\r\n/g, '\n');
  if (/^\s*[{[]/.test(clean)) {
    try {
      return JSON.parse(clean);
    } catch (e) {
      throw new SpecError(`the spec is not valid JSON (${e.message})`);
    }
  }
  const rows = clean.split('\n').map((l) => l.replace(/(^|\s)#.*$/, '')).filter((l) => l.trim() && l.trim() !== '---').map((l) => ({ indent: l.length - l.trimStart().length, text: l.trim() }));
  const block = (at, indent) => {
    if (rows[at.i].text.startsWith('- ')) {
      const list = [];
      while (at.i < rows.length && rows[at.i].indent === indent && rows[at.i].text.startsWith('- ')) {
        const rest = rows[at.i].text.slice(2);
        if (/^[\w"'][^:]*:(\s|$)/.test(rest) && !/^[[{]/.test(rest)) {
          rows[at.i] = { indent: indent + 2, text: rest };
          list.push(block(at, indent + 2));
        } else list.push(inline(rest)), at.i++;
      }
      return list;
    }
    const map = {};
    while (at.i < rows.length && rows[at.i].indent === indent && !rows[at.i].text.startsWith('- ')) {
      const m = /^("[^"]*"|'[^']*'|[^:]+?):(?:\s+(.*))?$/.exec(rows[at.i].text);
      if (!m) throw new SpecError(`cannot read this line: ${rows[at.i].text}`);
      at.i++;
      const key = scalar(m[1]);
      if (m[2] !== undefined && m[2] !== '') map[key] = inline(m[2]);
      else if (at.i < rows.length && (rows[at.i].indent > indent || (rows[at.i].indent === indent && rows[at.i].text.startsWith('- ')))) map[key] = block(at, rows[at.i].indent);
      else map[key] = null;
    }
    if (at.i < rows.length && rows[at.i].indent > indent) throw new SpecError(`unexpected indentation at: ${rows[at.i].text}`);
    return map;
  };
  if (!rows.length) throw new SpecError('the spec is empty');
  return block({ i: 0 }, rows[0].indent);
}

export const MAX_DEPTH = 64;

// Any depth is safe: below MAX_DEPTH a value is replaced, not walked.
export function redact(value, names = []) {
  const secret = new Set(names.map((n) => n.toLowerCase()));
  const walk = (v, key = '', inHeaders = false, depth = 0) => {
    if (depth > MAX_DEPTH && v !== null && typeof v === 'object') return '<too deep>';
    if (typeof v === 'string') return SECRET_VALUE.test(v.trim()) ? REDACTED : v;
    if (Array.isArray(v)) return v.map((x) => walk(x, key, inHeaders, depth + 1));
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      if (SECRET_KEY.test(k) || secret.has(k.toLowerCase())) return [k, REDACTED];
      if (inHeaders) return [k, k.toLowerCase() === 'content-type' ? x : REDACTED];
      return [k, walk(x, k, /^headers$/i.test(k), depth + 1)];
    }));
  };
  return walk(value);
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pathPattern = (p) => p.split('/').map((seg) => (/^\{[^}]+\}$/.test(seg) ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/');

function example(response) {
  const json = response?.content?.['application/json'];
  const first = json?.examples ? Object.values(json.examples)[0] : null;
  return first?.value ?? json?.example ?? json?.schema?.example ?? null;
}

export function stubsFromSpec(spec) {
  const stubs = [];
  for (const [path, item] of Object.entries(spec?.paths ?? {})) {
    for (const method of METHODS) {
      const op = item?.[method];
      if (!op) continue;
      const ok = Object.keys(op.responses ?? {}).filter((s) => /^2\d\d$/.test(s)).sort()[0];
      const body = ok ? example(op.responses[ok]) : null;
      const templated = path.includes('{');
      stubs.push(stub(method.toUpperCase(), path, templated, ok ? Number(ok) : 200, body));
    }
  }
  return stubs;
}

function stub(method, path, templated, status, body, headers = {}) {
  const response = { status, headers: { 'Content-Type': 'application/json', ...headers }, ...(body !== null && body !== undefined ? { jsonBody: body } : {}) };
  return { file: `${method.toLowerCase()}-${slug(path)}.json`, mapping: { name: `${method} ${path}`, request: { method, ...(templated ? { urlPathPattern: pathPattern(path) } : { urlPath: path }) }, response } };
}

export function stubsFromCalls(calls) {
  return calls.map((c) => stub(String(c.method ?? 'GET').toUpperCase(), c.path, c.path.includes('{'), c.status ?? 200, c.body ?? null, c.headers ?? {}));
}

export function writeStubs(dir, stubs, names = []) {
  const target = join(dir, 'mappings');
  mkdirSync(target, { recursive: true });
  for (const s of stubs) writeFileSync(join(target, s.file), `${JSON.stringify(redact(s.mapping, names))}\n`);
  return stubs.length;
}

export function parseJournal(text) {
  const list = JSON.parse(text).requests ?? [];
  return list.map((r) => ({ method: r.request?.method ?? '?', url: r.request?.url ?? '?', status: r.response?.status ?? r.responseDefinition?.status ?? null }));
}
