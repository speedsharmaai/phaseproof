export class Unreadable extends Error {}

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

function unquote(text, no) {
  const q = text[0];
  let out = '';
  for (let i = 1; i < text.length; i++) {
    const c = text[i];
    if (q === '"' && c === '\\') {
      const n = text[++i];
      out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
    } else if (q === "'" && c === "'" && text[i + 1] === "'") {
      out += "'";
      i++;
    } else if (c === q) {
      if (text.slice(i + 1).trim()) bad(no, 'text after a closing quote');
      return out;
    } else out += c;
  }
  return bad(no, 'a quote that is never closed');
}

const isItem = (t) => t === '-' || t.startsWith('- ');
const looksLikeKey = (t) => /^(?:"[^"]*"|'[^']*'|[^\s'"[{][^:]*?):(?:\s|$)/.test(t);

function splitKey(text, no) {
  const at = text.search(/:(\s|$)/);
  if (at < 0) bad(no, 'expected "key: value"');
  let key = text.slice(0, at).trim();
  if (/^["']/.test(key)) key = unquote(key, no);
  else if (/^[?[{&*!|>%@`]/.test(key) || /["']/.test(key)) bad(no, 'a key this reader does not understand');
  return { key, rest: text.slice(at + 1).trim() };
}

function flowList(text, no) {
  if (!text.endsWith(']')) bad(no, 'a list that does not end on its line');
  const inner = text.slice(1, -1).trim();
  const list = [];
  if (inner) {
    let item = '';
    let quote = null;
    const push = () => {
      const t = item.trim();
      if (!t || /^[[{]/.test(t)) bad(no, 'an empty or nested item in a [ ] list');
      list.push({ line: no, scalar: /^["']/.test(t) ? unquote(t, no) : t });
      item = '';
    };
    for (const c of inner) {
      if (quote) quote = c === quote ? null : quote;
      else if (c === '"' || c === "'") quote = c;
      if (c === ',' && !quote) push();
      else item += c;
    }
    push();
  }
  return { line: no, list };
}

function inline(text, no) {
  const c = text[0];
  if (c === '"' || c === "'") return { line: no, scalar: unquote(text, no) };
  if (c === '[') return flowList(text, no);
  if (c === '{') return text === '{}' ? { line: no, entries: [] } : bad(no, 'a { } map');
  if ('|>&*!%@`'.includes(c)) bad(no, 'block text, an anchor, an alias or a tag, which this reader does not read');
  if (/:(\s|$)/.test(text)) bad(no, 'a value with ": " in it');
  return { line: no, scalar: text };
}

function child(rows, pos, parent, no) {
  const next = rows[pos.i];
  return next && next.indent > parent ? block(rows, pos) : { line: no, scalar: '' };
}

function list(rows, pos) {
  const indent = rows[pos.i].indent;
  const node = { line: rows[pos.i].no, list: [] };
  while (pos.i < rows.length && rows[pos.i].indent === indent && isItem(rows[pos.i].text)) {
    const row = rows[pos.i];
    const rest = row.text === '-' ? '' : row.text.slice(2).trimStart();
    if (!rest) {
      pos.i++;
      node.list.push(child(rows, pos, indent, row.no));
    } else if (isItem(rest)) bad(row.no, 'a list inside a list item on one line');
    else if (looksLikeKey(rest)) {
      rows[pos.i] = { indent: indent + row.text.length - rest.length, text: rest, no: row.no };
      node.list.push(map(rows, pos));
    } else {
      pos.i++;
      node.list.push(inline(rest, row.no));
      if (rows[pos.i]?.indent > indent) bad(rows[pos.i].no, 'text continues a value on several lines');
    }
  }
  return node;
}

function map(rows, pos) {
  const indent = rows[pos.i].indent;
  const node = { line: rows[pos.i].no, entries: [] };
  const seen = new Set();
  while (pos.i < rows.length && rows[pos.i].indent === indent) {
    const row = rows[pos.i];
    if (isItem(row.text)) bad(row.no, 'a list item where a key was expected');
    const { key, rest } = splitKey(row.text, row.no);
    pos.i++;
    const next = rows[pos.i];
    let value;
    if (!rest) value = next && (next.indent > indent || (next.indent === indent && isItem(next.text))) ? block(rows, pos) : { line: row.no, scalar: '' };
    else {
      value = inline(rest, row.no);
      if (next?.indent > indent) bad(next.no, 'text continues a value on several lines');
    }
    if (seen.has(key)) bad(row.no, 'a key that appears twice');
    seen.add(key);
    node.entries.push({ key, line: row.no, value });
  }
  if (rows[pos.i]?.indent > indent) bad(rows[pos.i].no, 'unexpected indentation');
  return node;
}

function block(rows, pos) {
  return isItem(rows[pos.i].text) ? list(rows, pos) : map(rows, pos);
}

function parseChunk(text, first) {
  const rows = [];
  text.split('\n').forEach((raw, i) => {
    const no = first + i;
    const line = raw.replace(/\r$/, '');
    if (/^ *\t/.test(line)) bad(no, 'a tab used as indentation');
    const body = stripComment(line).trimEnd();
    if (body.trim()) rows.push({ indent: body.length - body.trimStart().length, text: body.trimStart(), no });
  });
  if (!rows.length) return null;
  const pos = { i: 0 };
  const root = block(rows, pos);
  if (pos.i < rows.length) bad(rows[pos.i].no, 'unexpected indentation');
  return root;
}

export function parseDocs(text) {
  const docs = [];
  let chunk = [];
  let first = 1;
  let skip = false;
  const flush = () => {
    try {
      docs.push({ node: parseChunk(chunk.join('\n'), first) });
    } catch (e) {
      if (!(e instanceof Unreadable)) throw e;
      docs.push({ node: null, error: e.message });
    }
  };
  text.split('\n').forEach((line, i) => {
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
