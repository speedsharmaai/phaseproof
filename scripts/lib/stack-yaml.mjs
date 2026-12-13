export class Unreadable extends Error {}

const MAX_FLOW_DEPTH = 8;
const MAX_ALIAS_NODES = 10_000;
const BLOCK_HEADER = /^[|>](?:[1-9][+-]?|[+-][1-9]?)?$/;
const NAME = /^[\w.-]{1,100}$/;

// Block text under these keys is skipped without a note: no reader here looks at it.
const QUIET_KEYS = new Map([
  ['command', 'shell'],
  ['entrypoint', 'shell'],
  ['args', 'shell'],
  ['description', 'prose'],
  ['summary', 'prose'],
  ['script', 'shell'],
  ['test', 'check'],
  ['healthcheck', 'check'],
]);
const isQuiet = (key, quoted) => !quoted && (QUIET_KEYS.has(key) || key.startsWith('x-'));

const bad = (line, why) => {
  throw new Unreadable(`line ${line}: ${why}`);
};

function stripComment(s) {
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = null;
    } else if ((c === '"' || c === "'") && (i === 0 || /[\s[,{]/.test(s[i - 1]))) quote = c;
    else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i);
  }
  return s;
}

function readQuoted(text, at, no) {
  const q = text[at];
  let out = '';
  for (let i = at + 1; i < text.length; i++) {
    const c = text[i];
    if (q === '"' && c === '\\') {
      const n = text[++i];
      out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
    } else if (q === "'" && c === "'" && text[i + 1] === "'") {
      out += "'";
      i++;
    } else if (c === q) return { value: out, end: i + 1 };
    else out += c;
  }
  return bad(no, 'a quote that is never closed');
}

function unquote(text, no) {
  const { value, end } = readQuoted(text, 0, no);
  if (text.slice(end).trim()) bad(no, 'text after a closing quote');
  return value;
}

const isItem = (t) => t === '-' || t.startsWith('- ');
const looksLikeKey = (t) => /^(?:"[^"]*"|'[^']*'|[^\s'"[{][^:]*?):(?:\s|$)/.test(t);

// How many nodes a reader walking this node would meet, aliases counted at every use.
const sizeOf = (n) => n.size ?? 1;
const withSize = (n) => {
  n.size = 1;
  for (const c of n.list ?? n.entries.map((e) => e.value)) n.size += sizeOf(c);
  return n;
};

function splitKey(text, no) {
  const at = text.search(/:(\s|$)/);
  if (at < 0) bad(no, 'expected "key: value"');
  let key = text.slice(0, at).trim();
  const quoted = /^["']/.test(key);
  if (quoted) key = unquote(key, no);
  else if (/^[?[{&*!|>%@`]/.test(key) || /["']/.test(key)) bad(no, 'a key this reader does not understand');
  return { key, quoted, rest: text.slice(at + 1).trim() };
}

// An alias to skipped block text is as unread as the block text itself, so outside a quiet place it gives the same note.
function useAlias(name, no, ctx, quiet = false) {
  if (!NAME.test(name)) bad(no, 'an alias name this reader does not understand');
  const target = ctx.anchors.get(name);
  if (!target) bad(no, 'an alias to an anchor that is not defined above it');
  if (target.unread && !quiet) bad(no, 'block text, which this reader does not read');
  ctx.budget.spent += sizeOf(target);
  if (ctx.budget.spent > MAX_ALIAS_NODES) bad(no, 'too many aliases');
  return target;
}

const skipSpace = (st) => {
  while (st.i < st.s.length && (st.s[st.i] === ' ' || st.s[st.i] === '\t')) st.i++;
};

function flowNode(st, no, depth, ctx) {
  skipSpace(st);
  const { s } = st;
  const c = s[st.i];
  if (c === '[' || c === '{') return c === '[' ? flowList(st, no, depth, ctx) : flowMap(st, no, depth, ctx);
  if (c === '"' || c === "'") {
    const { value, end } = readQuoted(s, st.i, no);
    st.i = end;
    return { line: no, scalar: value };
  }
  if (c === '*') {
    let end = st.i + 1;
    while (end < s.length && !' \t,]}'.includes(s[end])) end++;
    const name = s.slice(st.i + 1, end);
    st.i = end;
    return useAlias(name, no, ctx);
  }
  if (c === undefined || ',]}'.includes(c)) bad(no, 'an empty item in a [ ] or { } collection');
  if ('&!|>%@`'.includes(c)) bad(no, 'an anchor, a tag or block text inside a [ ] or { } collection');
  let end = st.i;
  while (end < s.length && !',[]{}'.includes(s[end])) end++;
  if (s[end] === '[' || s[end] === '{') bad(no, 'a [ ] or { } collection in the middle of text');
  const text = s.slice(st.i, end).trim();
  if (/:(\s|$)/.test(text)) bad(no, 'a value with ": " in it');
  st.i = end;
  return { line: no, scalar: text };
}

function enter(depth, no) {
  if (depth > MAX_FLOW_DEPTH) bad(no, 'a [ ] or { } collection nested too deeply');
}

function flowList(st, no, depth, ctx) {
  enter(depth, no);
  const list = [];
  st.i++;
  for (;;) {
    skipSpace(st);
    if (st.i >= st.s.length) bad(no, 'a list that does not end on its line');
    if (st.s[st.i] === ']') {
      st.i++;
      break;
    }
    list.push(flowNode(st, no, depth + 1, ctx));
    skipSpace(st);
    const c = st.s[st.i];
    if (c === ',') st.i++;
    else if (c === ']') {
      st.i++;
      break;
    } else bad(no, c === undefined ? 'a list that does not end on its line' : 'items in a [ ] list that are not separated by commas');
  }
  return withSize({ line: no, list });
}

function flowKey(st, no) {
  const { s } = st;
  const c = s[st.i];
  if (c === '"' || c === "'") {
    const { value, end } = readQuoted(s, st.i, no);
    st.i = end;
    skipSpace(st);
    if (s[st.i] !== ':') bad(no, 'a { } entry that is not "key: value"');
    st.i++;
    return { key: value, quoted: true };
  }
  let end = st.i;
  while (end < s.length && !',[]{}'.includes(s[end]) && !(s[end] === ':' && (end + 1 === s.length || ' \t,}'.includes(s[end + 1])))) end++;
  if (s[end] !== ':') bad(no, 'a { } entry that is not "key: value"');
  const key = s.slice(st.i, end).trim();
  if (!key || /^[?&*!|>%@`]/.test(key) || /["']/.test(key)) bad(no, 'a key this reader does not understand');
  st.i = end + 1;
  return { key, quoted: false };
}

function flowMap(st, no, depth, ctx) {
  enter(depth, no);
  const entries = [];
  const seen = new Set();
  st.i++;
  for (;;) {
    skipSpace(st);
    if (st.i >= st.s.length) bad(no, 'a { } map that does not end on its line');
    if (st.s[st.i] === '}') {
      st.i++;
      break;
    }
    const { key, quoted } = flowKey(st, no);
    if (!quoted && key === '<<') bad(no, 'a merge key inside a { } map');
    skipSpace(st);
    const next = st.s[st.i];
    const value = next === ',' || next === '}' ? { line: no, scalar: '' } : flowNode(st, no, depth + 1, ctx);
    if (seen.has(key)) bad(no, 'a key that appears twice');
    seen.add(key);
    entries.push({ key, line: no, value });
    skipSpace(st);
    const c = st.s[st.i];
    if (c === ',') st.i++;
    else if (c === '}') {
      st.i++;
      break;
    } else bad(no, c === undefined ? 'a { } map that does not end on its line' : 'entries in a { } map that are not separated by commas');
  }
  return withSize({ line: no, entries });
}

function flow(text, no, ctx) {
  const st = { s: text, i: 0 };
  const node = flowNode(st, no, 1, ctx);
  skipSpace(st);
  if (st.i < text.length) bad(no, 'text after a closing bracket');
  return node;
}

function inline(text, no, ctx) {
  const c = text[0];
  if (c === '"' || c === "'") return { line: no, scalar: unquote(text, no) };
  if (c === '[' || c === '{') return flow(text, no, ctx);
  if ('&*!%@`'.includes(c)) bad(no, 'a tag, or an anchor or alias in a place this reader does not read');
  if (/:(\s|$)/.test(text)) bad(no, 'a value with ": " in it');
  return { line: no, scalar: text };
}

// Block text is skipped by its indentation and never read. The node it leaves has no scalar, so it reads as absent.
function blockText(header, row, indent, rows, pos, quiet) {
  if (!BLOCK_HEADER.test(header)) bad(row.no, 'block text this reader does not understand');
  if (!quiet) bad(row.no, 'block text, which this reader does not read');
  while (pos.i < rows.length && rows[pos.i].indent > indent) rows[pos.i++].skipped = true;
  return { line: row.no, unread: true };
}

// quiet: this value belongs directly to a key the scanner never reads (or is an item of a list that does).
function valueOf(rest, row, indent, rows, pos, inList, quiet = false) {
  let name = null;
  if (rest[0] === '&') {
    const gap = rest.search(/\s/);
    name = gap < 0 ? rest.slice(1) : rest.slice(1, gap);
    if (!NAME.test(name)) bad(row.no, 'an anchor name this reader does not understand');
    rest = gap < 0 ? '' : rest.slice(gap).trimStart();
    if (rest[0] === '*') bad(row.no, 'an anchor on an alias');
  }
  let node;
  const next = rows[pos.i];
  if (!rest) node = next && (next.indent > indent || (!inList && next.indent === indent && isItem(next.text))) ? block(rows, pos, quiet) : { line: row.no, scalar: '' };
  else if (rest[0] === '|' || rest[0] === '>') node = blockText(rest, row, indent, rows, pos, quiet);
  else {
    if (rest[0] === '*') node = useAlias(rest.slice(1), row.no, pos, quiet);
    else node = inline(rest, row.no, pos);
    if (rows[pos.i]?.indent > indent) bad(rows[pos.i].no, 'text continues a value on several lines');
  }
  if (name) pos.anchors.set(name, node);
  return node;
}

function list(rows, pos, quiet = false) {
  const indent = rows[pos.i].indent;
  const node = { line: rows[pos.i].no, list: [] };
  while (pos.i < rows.length && rows[pos.i].indent === indent && isItem(rows[pos.i].text)) {
    const row = rows[pos.i];
    const rest = row.text === '-' ? '' : row.text.slice(2).trimStart();
    if (isItem(rest)) bad(row.no, 'a list inside a list item on one line');
    else if (rest && looksLikeKey(rest)) {
      rows[pos.i] = { indent: indent + row.text.length - rest.length, text: rest, no: row.no, tab: row.tab, skipped: row.skipped };
      node.list.push(map(rows, pos));
    } else {
      pos.i++;
      node.list.push(valueOf(rest, row, indent, rows, pos, true, quiet));
    }
  }
  return withSize(node);
}

function merged(source, no) {
  const parts = source.list ?? [source];
  for (const part of parts) if (!part.entries) bad(no, 'a merge key that is not a map');
  return parts;
}

function map(rows, pos) {
  const indent = rows[pos.i].indent;
  const node = { line: rows[pos.i].no, entries: [] };
  const seen = new Set();
  const merges = [];
  while (pos.i < rows.length && rows[pos.i].indent === indent) {
    const row = rows[pos.i];
    if (isItem(row.text)) bad(row.no, 'a list item where a key was expected');
    const { key, quoted, rest } = splitKey(row.text, row.no);
    pos.i++;
    const value = valueOf(rest, row, indent, rows, pos, false, isQuiet(key, quoted));
    if (key === '<<' && !quoted) {
      if (merges.length) bad(row.no, 'two merge keys in one map');
      merges.push({ no: row.no, parts: merged(value, row.no) });
      continue;
    }
    if (seen.has(key)) bad(row.no, 'a key that appears twice');
    seen.add(key);
    node.entries.push({ key, line: row.no, value });
  }
  if (rows[pos.i]?.indent > indent) bad(rows[pos.i].no, 'unexpected indentation');
  for (const { parts } of merges) {
    for (const part of parts) {
      for (const e of part.entries) {
        if (seen.has(e.key)) continue;
        seen.add(e.key);
        node.entries.push(e);
      }
    }
  }
  return withSize(node);
}

// Quiet reaches a list directly under a quiet key, never a map: a map below an x- key can be merged into a service.
function block(rows, pos, quiet = false) {
  return isItem(rows[pos.i].text) ? list(rows, pos, quiet) : map(rows, pos);
}

function parseChunk(text, first, budget) {
  const rows = [];
  text.split('\n').forEach((raw, i) => {
    const no = first + i;
    const line = raw.replace(/\r$/, '');
    const body = stripComment(line).trimEnd();
    if (body.trim()) rows.push({ indent: body.length - body.trimStart().length, text: body.trimStart(), no, tab: /^ *\t/.test(line) });
  });
  if (!rows.length) return null;
  const pos = { i: 0, anchors: new Map(), budget };
  const root = block(rows, pos);
  for (const r of rows) if (r.tab && !r.skipped) bad(r.no, 'a tab used as indentation');
  if (pos.i < rows.length) bad(rows[pos.i].no, 'unexpected indentation');
  return root;
}

export function parseDocs(text) {
  const docs = [];
  const budget = { spent: 0 };
  let chunk = [];
  let first = 1;
  let skip = false;
  const flush = () => {
    try {
      docs.push({ node: parseChunk(chunk.join('\n'), first, budget) });
    } catch (e) {
      if (!(e instanceof Unreadable)) throw e;
      docs.push({ node: null, error: e.message });
    }
  };
  text.replace(/\r\n/g, '\n').split('\n').forEach((line, i) => {
    if (/^---(\s|$)/.test(line) || /^\.\.\.\s*$/.test(line)) {
      flush();
      chunk = [];
      first = i + 2;
      skip = false;
      if (/^---\s+(?!#)\S/.test(line)) {
        docs.push({ node: null, error: `line ${i + 1}: content after "---" on the same line` });
        skip = true;
      }
    } else if (!skip) chunk.push(line);
  });
  flush();
  return docs.filter((d) => d.node || d.error);
}

export function parseYaml(text) {
  const [doc] = parseDocs(text);
  if (doc?.error) throw new Unreadable(doc.error);
  return doc?.node ?? null;
}

export const entry = (node, key) => node?.entries?.find((e) => e.key === key);
export const value = (node, key) => entry(node, key)?.value;
export const scalar = (node) => (typeof node?.scalar === 'string' ? node.scalar : undefined);
export const items = (node) => node?.list ?? [];
