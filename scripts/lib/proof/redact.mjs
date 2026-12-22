// Takes secrets out of everything a report shows. It works on text only: it cannot see inside a screenshot or a video.
import { lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const HIDDEN = '<redacted>';
export const MIN_LENGTH = 6;
const MAX_ENV_BYTES = 256 * 1024;
export const MAX_ENV_FILES = 200;
export const MAX_SECRETS = 2000;
const MAX_DIRS = 5000;
const MAX_DEPTH = 100;
const MAX_QUOTED_LINES = 200;
// A shorter start of a secret at the end of a text is more likely a word of its own: /orders, with a bucket called orders-v2.
const MIN_CUT = 8;
export const MAX_PER_LINE = 50;
const ENV_FILE = /^\.env(\..*)?$|\.env$|^\.envrc$/;
const SKIP_DIRS = new Set(['node_modules', '.git', '.phaseproof', 'vendor']);

// The one exception to "every env value of 6 characters or more is a pattern": an ordinary setting under an ordinary name.
// Both halves must hold, so anything that is named like a secret, or is not one of these exact values, is still hidden.
const SECRET_NAME = /secret|pass|pwd|pswd|bearer|hmac|auth|cred|cookie|sig|salt|private|session|dsn|otp/i;
// These are inside other words too (shipping, keyspace, tokenizer), so they count only where a word of the name ends.
const SECRET_WORD = /(?:key|token|pin|pw)(?:s|id|ids|code|file|path|value|val|hash|store|pair|str|string|data|num|number|b64|base64|ring|phrase|material|hex|pairs|prod|dev|test|live)?(?:v?\d+)?$/i;
const NAME_PARTS = /[_.-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/;
const secretName = (name) => SECRET_NAME.test(name) || name.split(NAME_PARTS).some((part) => SECRET_WORD.test(part));
const ORDINARY = new Set(['production', 'development', 'staging', 'testing', 'localhost', '127.0.0.1', '0.0.0.0', 'enabled', 'disabled', 'warning', 'verbose', 'silent', 'console']);
export function ordinary(name, value, services = []) {
  if (secretName(name)) return false;
  if (ORDINARY.has(value) || services.includes(value)) return true;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const plain = ['http:', 'https:', 'redis:', 'amqp:', 'mongodb:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash && ['', '/'].includes(url.pathname);
  return plain && (services.includes(url.hostname) || url.hostname === 'localhost');
}

const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*(\+?=|:)(.*)$/;
// The lookbehind keeps the search linear: a name is tried once, from where it starts.
const NAMED_VALUE = /(?<![A-Za-z0-9_.-])[A-Za-z_][A-Za-z0-9_.-]*\+?=/g;
const OPENS_ASSIGNED = /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*[=:]/;
const NAME_CHAR = /[A-Za-z0-9_.-]/;
const QUOTES = new Set(['"', "'", '`']);
const DECLARES = /(?:^|[\s;&|({])(?:export|declare|local|readonly|typeset)(?:[ \t]+-[A-Za-z]+)*[ \t]+$/;
const SEPARATOR = /[\s;&|]/;
const ESCAPED = { n: '\n', t: '\t', r: '\r', '\n': '' };

const unescaped = (value) => value.replace(/\\(.)/gs, (_, c) => ESCAPED[c] ?? c);

// The text of one assignment without what joins it to the next: spaces, ; & | and the word export.
export function beforeNext(text) {
  let end = text.length;
  for (;;) {
    if (end && SEPARATOR.test(text[end - 1])) end--;
    else if (text.startsWith('export', end - 6) && end >= 6 && !NAME_CHAR.test(text[end - 7] ?? '')) end -= 6;
    else return text.slice(0, end).trim();
  }
}

function closing(text, quote) {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === quote) return i;
  }
  return -1;
}

// Every way the text after "=" may be meant. A reader of env files disagrees with another on quotes and comments, so all of them are taken.
function readings(rest, following) {
  const value = rest.trim();
  const quote = value[0];
  if (quote !== '"' && quote !== "'" && quote !== '`') {
    const comment = value.search(/\s#/);
    const plain = comment === -1 ? value : value.slice(0, comment).trim();
    const cut = plain.indexOf(';');
    return [plain, value, ...(cut > 0 ? [plain.slice(0, cut).trim()] : []), ...(plain.includes('\\') ? [unescaped(plain)] : [])];
  }
  let body = value.slice(1);
  let end = closing(body, quote);
  for (let n = 0; end === -1 && n < MAX_QUOTED_LINES && n < following.length; n++) {
    body += `\n${following[n]}`;
    end = closing(body, quote);
  }
  if (end === -1) {
    const first = value.indexOf(quote, 1);
    return [value.slice(1), value, ...(first === -1 ? [] : [value.slice(1, first)])];
  }
  const inner = body.slice(0, end);
  const out = [inner, unescaped(inner)];
  const first = body.indexOf(quote);
  if (first !== end) out.push(body.slice(0, first));
  const after = body.slice(end + 1).split('\n')[0];
  if (after.trim() && !/^\s+#|^\s*;/.test(after)) {
    const last = body.lastIndexOf(quote);
    out.push(body.slice(0, last), value);
  }
  return out;
}

// The quoted parts of a line that do close, as [opening, closing] places.
function quoted(line) {
  const found = [];
  let quote = null;
  let from = 0;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '\\' && quote !== "'") i++;
    else if (quote === c) {
      quote = null;
      found.push([from, i]);
    } else if (!quote && (c === '"' || c === "'" || c === '`')) {
      quote = c;
      from = i;
    }
  }
  return found;
}

// A " #" outside quotes starts a comment.
function commentAt(line, pairs, from = 0) {
  let pair = 0;
  for (const m of line.matchAll(/\s#/g)) {
    if (m.index < from) continue;
    while (pair < pairs.length && pairs[pair][1] < m.index) pair++;
    if (pair >= pairs.length || pairs[pair][0] > m.index) return m.index;
  }
  return line.length;
}

// A quote that starts a word between from and to, and does not close on its line. The one in "it's" starts none.
function opensUnclosed(line, pairs, from, to) {
  let pair = 0;
  for (const m of line.matchAll(/(?<=^|[=\s])["'`]/g)) {
    if (m.index < from) continue;
    if (m.index >= to) break;
    while (pair < pairs.length && pairs[pair][1] < m.index) pair++;
    if (pair >= pairs.length || pairs[pair][0] > m.index) return true;
  }
  return false;
}

// Where assignments may begin on a line, after its own start: after a space, ";", "&&", "||", "(", "{" or a closing quote.
// Never inside a word, so the query of a URL and a "=" of a base64 value start nothing.
function nextStarts(line, pairs) {
  const closed = new Set(pairs.map(([, to]) => to + 1));
  const begins = (at) => {
    const before = line[at - 1];
    if (/[\s;(]/.test(before) || closed.has(at)) return true;
    if (QUOTES.has(before)) return DECLARES.test(line.slice(Math.max(0, at - 60), at - 1));
    if (before === '{') return line[at - 2] !== '$';
    return (before === '&' || before === '|') && line[at - 2] === before;
  };
  const comment = commentAt(line, pairs);
  const found = [];
  for (const m of line.matchAll(NAMED_VALUE)) {
    if (m.index > comment) break;
    if (!m.index || !begins(m.index)) continue;
    found.push(m.index);
    if (found.length === MAX_PER_LINE) break;
  }
  return found;
}

const EXPANSION = /\$\{(?:([A-Za-z_][A-Za-z0-9_]*)(:?[-=+]))?/y;

// ${NAME:-default} and its relatives, nested too: each default, and the value with the defaults put in.
export function withDefaults(value, crowded = () => {}, seen = () => {}) {
  if (!value.includes('${')) return [];
  const found = [];
  const open = [{ text: '' }];
  for (let i = 0; i < value.length; i++) {
    EXPANSION.lastIndex = i;
    const m = value[i] === '$' ? EXPANSION.exec(value) : null;
    if (m) {
      open.push({ as: m[0], name: m[1], default: Boolean(m[2]), text: '' });
      i += m[0].length - 1;
    } else if (value[i] === '}' && open.length > 1) {
      const done = open.pop();
      if (done.default) {
        if (found.length < MAX_PER_LINE) {
          found.push(done.text);
          seen(done.name, done.text);
        } else crowded();
      }
      open.at(-1).text += done.default ? done.text : `${done.as}${done.text}}`;
    } else open.at(-1).text += value[i];
  }
  const whole = open.map((o) => `${o.as ?? ''}${o.text}`).join('');
  return found.length ? [...found, whole] : [];
}

// A value written in a way the readings above may get wrong, so the report names its variable instead of staying silent.
// text runs from the value's first character; it is looked at up to the next assignment (end), a comment or the end of its line.
export function unclear(text, end = text.length, shell = true) {
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const before = text[i - 1];
    if (quote === "'") {
      if (c !== "'") continue;
    } else if (quote) {
      if (c === '\\') i++;
      else if (c === '`' || (c === '$' && text[i + 1] === '(')) return true;
      if (c !== quote) continue;
    } else {
      if (i >= end || c === '\n' || (c === '#' && /\s/.test(before ?? ''))) return false;
      if (c === '`' || (c === '$' && (text[i + 1] === '(' || text[i + 1] === "'"))) return true;
      // A .env reader takes these as part of the value, which is then hidden whole.
      if (shell && (c === '\\' || ((c === '>' || c === '<') && i && !/\s/.test(before)))) return true;
      if ((c === '"' || c === "'") && (shell || !i)) {
        if (i && !/\s/.test(before)) return true;
        quote = c;
      }
      continue;
    }
    quote = null;
    if (text[i + 1] !== undefined && !/[\s;&|)]/.test(text[i + 1])) return true;
  }
  return false;
}

const continued = (line) => {
  let slashes = 0;
  while (line[line.length - 1 - slashes] === '\\') slashes++;
  return slashes % 2 === 1;
};

// KEY=value lines, with "export", quotes, comments, several assignments on a line and quoted values over several lines.
// A value can be given more than once: every reading of it that could be the secret. shell: the file is run by a shell (.envrc).
// crowded is called for a line with more assignments than are read, unread with the name of a value that is not fully understood.
// written is called with every line that is not a comment, assigned with each real assignment and its first reading.
export function parseEnv(text, { shell = false, crowded = () => {}, unread = () => {}, written = () => {}, assigned = () => {} } = {}) {
  const out = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  // The last line of the quoted value that is open, and where it closes there.
  let open = { until: -1, at: 0, quote: '' };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const inside = i <= open.until;
    const closes = inside && i === open.until ? open.at : -1;
    if (!inside && line.trimStart().startsWith('#')) continue;
    const pairs = quoted(line);
    const cut = commentAt(line, pairs, closes + 1);
    // A " #" after a quote that is still open may be part of the value.
    const runsOn = (inside && closes === -1) || opensUnclosed(line, pairs, closes + 1, cut);
    written(runsOn ? line : line.slice(0, cut), ASSIGNMENT.exec(line)?.[1] ?? '');
    if (line.trimStart().startsWith('#')) continue;
    const next = nextStarts(line, pairs);
    // With the one at the start of the line, that is more assignments than are read.
    if (next.length === MAX_PER_LINE) crowded();
    const following = lines.slice(i + 1, i + 1 + MAX_QUOTED_LINES);
    const seen = new Set();
    let after = 0;
    let pair = 0;
    for (const start of [0, ...next.slice(0, MAX_PER_LINE - 1)]) {
      const m = ASSIGNMENT.exec(line.slice(start));
      if (!m) continue;
      const [, name, sign] = m;
      let [, , , rest] = m;
      const from = start + m[0].length - rest.length;
      // export "NAME=value": the value ends where that quote does.
      const wrapper = start && QUOTES.has(line[start - 1]) ? rest.indexOf(line[start - 1]) : -1;
      if (wrapper !== -1) rest = rest.slice(0, wrapper);
      while (after < next.length && next[after] <= from) after++;
      const values = readings(rest, following);
      if (after < next.length) values.push(beforeNext(line.slice(from, next[after])));
      const plain = rest.trim();
      // A line that does not open with an assignment, or has shell joining before this one, is a command: a space ends the value.
      const command = shell || !OPENS_ASSIGNED.test(line) || /[;({]|&&|\|\|/.test(line.slice(0, start));
      if (!/^["'`]/.test(plain)) {
        values.push(beforeNext(plain));
        if (command) values.push(plain.split(/[\s;&|)]/, 1)[0]);
      }
      const joined = /^\s*["']/.test(rest) ? [plain, ...following].join('\n') : plain;
      const stop = after < next.length ? next[after] - from - (rest.length - rest.trimStart().length) : joined.length;
      while (pair < pairs.length && pairs[pair][1] < start) pair++;
      // What looks like an assignment inside quotes, in an array or in the middle of a quoted value is only text.
      const list = line.lastIndexOf('=(', start - 2);
      const real = !(inside && (closes === -1 || start <= closes)) && !(pair < pairs.length && pairs[pair][0] < start - 1) && !(start && list !== -1 && line.indexOf(')', list) === -1);
      if (real && (sign === '+=' || plain.startsWith('(') || continued(line) || unclear(joined, stop, shell))) unread(name);
      if (real) assigned(name, values[0], plain[0]);
      if (QUOTES.has(plain[0]) && !inside && i > open.until && closing(plain.slice(1), plain[0]) === -1) {
        const n = following.findIndex((l) => closing(l, plain[0]) !== -1);
        if (n !== -1) open = { until: i + 1 + n, at: closing(following[n], plain[0]), quote: plain[0] };
      }
      for (const value of values.flatMap((v) => [v, ...withDefaults(v, crowded)])) {
        const id = `${name}=${value}`;
        if (!seen.has(id)) out.push([name, value]);
        seen.add(id);
      }
    }
  }
  return out;
}

// What a line is cut into to find key-like pieces, whatever its form.
const BETWEEN = /[\s"'`${}()[\];&|<>,@:/?=]+/;
const keyLike = (piece) => piece.length >= 8 && /[A-Za-z]/.test(piece) && /[0-9]/.test(piece);
// \n, \", \uXXXX and the like, escaped any number of times: JSON inside a JSON string writes \\n.
const ESCAPE = /\\+(?:u[0-9A-Fa-f]{4}|[nrt"'/])?/g;
// name=value inside a value, as a query or a connection string writes it. The value is looked ahead at, so the next name is still found.
const PART = /(?<![A-Za-z0-9_.-])-*([A-Za-z_][A-Za-z0-9_.-]*)[ \t]?=[ \t]?\\*["']?(?=([^&;"'\r\n]{0,2048}))/g;

const decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text; // a "%" that encodes nothing
  }
};

// --name value and -name value of a command line.
const FLAG = /(?<![A-Za-z0-9_.-])--?([A-Za-z][A-Za-z0-9_.-]*)[ \t]+(?:\\*["']([^"'\r\n]{1,2048})|([^\s"'&;-][^\s"'&;]{0,2047}))/g;
// "name":"value" of JSON, also with its quotes escaped as inside another string.
const JSON_PART = /"([A-Za-z_][A-Za-z0-9_.-]*)\\*"\s*:\s*(\\*)"/g;
// The same for a list: "keys":["a","b"].
const JSON_LIST = /"([A-Za-z_][A-Za-z0-9_.-]*)\\*"\s*:\s*\[([^\]]{0,2048})/g;
// jwt.secret.value, api.key.prod: these say which one it is, not what it is.
const WHICH_ONE = /^(?:value|current|default|primary|secondary|active|latest|old|new|prod|production|staging|dev|test|live|v?\d+)$/i;
// Words that only happen to hold "auth", "key", "pin" and the like. A whole value under such a name is hidden like any other.
const NOT_SECRET = new Set(['author', 'authors', 'authsource', 'authmechanism', 'pinned', 'passive', 'keyboard', 'monkey', 'signal', 'design']);

// The string that starts at from and was opened by a quote with that many backslashes. A quote with more of them is part of it.
function jsonString(line, from, depth) {
  const end = Math.min(line.length, from + 2048);
  let slashes = 0;
  for (let i = from; i < end; i++) {
    if (line[i] === '"' && slashes <= depth) return line.slice(from, i - slashes);
    slashes = line[i] === '\\' ? slashes + 1 : 0;
  }
  return line.slice(from, end);
}

// The values of the parts whose own name sounds like a secret: name=value raw and URL-decoded, "name":"value" raw and unescaped.
export function secretParts(line, crowded = () => {}) {
  const found = [];
  let parts = 0;
  const wanted = (dotted) => {
    // In spring.datasource.password the last part says what the value is.
    const names = dotted.split('.');
    while (names.length > 1 && WHICH_ONE.test(names.at(-1))) names.pop();
    const name = names.at(-1);
    if (!secretName(name) || NOT_SECRET.has(name.toLowerCase().replace(/[_-]/g, ''))) return false;
    if (++parts <= MAX_PER_LINE) return true;
    crowded();
    return false;
  };
  for (const [, name, rest] of line.matchAll(PART)) {
    if (!wanted(name)) continue;
    // It may end at the "&" or ";" only, or sooner: host=db password=x dbname=y.
    for (const value of [rest, rest.split(/[\s,}]/, 1)[0]]) {
      const raw = value.trim().replace(/\\+$/, '');
      found.push(raw, decoded(raw));
    }
  }
  for (const [, name, inQuotes, bare] of line.matchAll(FLAG)) if (wanted(name)) found.push(inQuotes ?? bare);
  for (const m of line.matchAll(JSON_PART)) {
    if (!wanted(m[1])) continue;
    const raw = jsonString(line, m.index + m[0].length, m[2].length);
    found.push(raw, unescaped(raw), unescaped(unescaped(raw)));
  }
  for (const [, name, items] of line.matchAll(JSON_LIST)) if (wanted(name)) found.push(...items.split(/[\s",\\]+/).filter(Boolean));
  return found;
}
// The password of scheme://user:password@host, up to the last "@" before the path. new URL() gives up on ${PORT}.
const URL_PASSWORD = /:\/\/[^\s/?#:@]*:([^\s/?#]*)@/g;

export function urlPasswords(text) {
  const found = [];
  for (const [, password] of text.matchAll(URL_PASSWORD)) found.push(password, decoded(password));
  return found;
}

const REFERENCE = /\$(?:\{([A-Za-z_][A-Za-z0-9_]*)(?::?[-=]([^{}$]*))?\}|([A-Za-z_][A-Za-z0-9_]*))/g;
const LEFT = /\$\{[^{}]*\}|\$[A-Za-z_][A-Za-z0-9_]*/;
const VARIABLE_STYLE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/;
const MAX_ROUNDS = 5;
const MAX_FILLED = 16 * 1024;

// $NAME, ${NAME} and ${NAME:-default} filled in from the same file, a few times over and never past a size.
export function fillReferences(value, known) {
  let text = value;
  let room = MAX_FILLED;
  for (let round = 0; round < MAX_ROUNDS && text.includes('$'); round++) {
    const next = text.replace(REFERENCE, (whole, braced, otherwise, bare) => {
      const found = known.get(braced ?? bare) || otherwise;
      if (found === undefined || found.length > room) return whole;
      room -= found.length;
      return found;
    });
    if (next === text) break;
    text = next;
  }
  return text;
}

// Whether words that touch a reference nothing could fill in would stay visible.
function loose(name, filled, services) {
  const parts = filled.split(LEFT);
  if (parts.length < 2) return false;
  return parts.some((part, i) => {
    const runs = part.split(BETWEEN);
    const touching = [...(i ? [runs[0]] : []), ...(i < parts.length - 1 ? [runs.at(-1)] : [])];
    return touching.some((run) => run.length >= MIN_LENGTH && !keyLike(run) && !ordinary(name, run, services));
  });
}

// Everything one env file gives to hide: what its assignments are read as, and then, however a line is written, its key-like pieces,
// URL passwords and defaults. The second part does not depend on understanding the line.
export function readEnv(text, { shell = false, services = [], crowded = () => {}, unread = () => {} } = {}) {
  const pieces = [];
  const known = new Map();
  const given = [];
  const written = (line, name) => {
    const flat = line.replace(ESCAPE, ' ');
    for (const form of flat === line ? [line] : [line, flat]) {
      for (const piece of form.split(BETWEEN)) if (keyLike(piece) && !ordinary(name, piece, services)) pieces.push(piece);
      pieces.push(...secretParts(form, crowded));
    }
    pieces.push(...urlPasswords(line));
    withDefaults(line, crowded, (owner, d) => {
      pieces.push(...[d, d.replace(/^["']|["']$/g, '')].filter((v) => !ordinary(owner, v, services) || !ordinary(name, v, services)));
    });
  };
  const names = new Set();
  const assigned = (name, value, quote) => {
    names.add(name);
    known.set(name, value);
    if (quote !== "'" && value.includes('$')) given.push([name, value]);
  };
  const values = parseEnv(text, { shell, crowded, unread, written, assigned }).filter(([name, v]) => !ordinary(name, v, services)).map(([, v]) => v);
  for (const [name, value] of given) {
    const filled = fillReferences(value, known);
    if (filled !== value && !ordinary(name, filled, services)) values.push(filled);
    if (filled !== value) values.push(...secretParts(filled, crowded));
    if (loose(name, filled, services)) unread(name);
  }
  // OAUTH2_CLIENT_SECRET mixes letters and digits too, and a note has to be able to say it.
  return [...values, ...pieces.filter((piece) => !(names.has(piece) && VARIABLE_STYLE.test(piece)))];
}

// Env files of the project, nearest first. What could not be looked at is named, never passed over.
export function envFiles(root) {
  const files = [];
  const skipped = [];
  const unreadable = [];
  const todo = [''];
  let next = 0;
  for (; next < todo.length && next < MAX_DIRS; next++) {
    const rel = todo[next];
    let entries;
    try {
      entries = readdirSync(join(root, rel), { withFileTypes: true });
    } catch {
      unreadable.push(`${rel || '.'}/`);
      continue;
    }
    for (const e of entries.sort((x, y) => (x.name < y.name ? -1 : 1))) {
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) todo.push(path);
      } else if (ENV_FILE.test(e.name)) (files.length < MAX_ENV_FILES ? files : skipped).push(path);
    }
  }
  return { files: files.sort(), skipped, unreadable, unsearched: Math.max(0, todo.length - next) };
}

const SECRET_HEADER = /authorization|cookie|token|api[-_]?key|secret|signature|session/i;

function headerValues(value, found, depth = 0) {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') return found;
  for (const [key, child] of Object.entries(value)) {
    if (key.toLowerCase() === 'headers' && child !== null && typeof child === 'object') {
      for (const [name, v] of Object.entries(child)) {
        if (!SECRET_HEADER.test(name)) continue;
        for (const one of [v].flat().filter((x) => typeof x === 'string')) {
          found.push(one, one.replace(/^\s*(bearer|basic|token)\s+/i, ''));
          if (/cookie/i.test(name)) for (const pair of one.split(';')) found.push(pair.slice(pair.indexOf('=') + 1).trim());
        }
      }
    }
    headerValues(child, found, depth + 1);
  }
  return found;
}

const PEM_MARK = /-----(?:BEGIN|END) [^-\r\n]*-----/g;

// The lines of a value an app may print one by one: a key, written with real newlines or with "\n" once or twice over.
export function linesOf(value) {
  const found = new Set();
  // In C:\new\temp the "\n" is no newline.
  const rounds = /^[A-Za-z]:\\/.test(value) ? 1 : 3;
  for (let text = value, n = 0; n < rounds; n++, text = unescaped(text)) {
    const body = text.replace(PEM_MARK, ' ');
    const isKey = body !== text;
    if (!/[\r\n]/.test(text) && (!isKey || /\\[nr]/.test(text))) continue;
    // A key may also be indented, or have spaces where its line ends were.
    for (const line of body.split(isKey ? /\s+/ : /[\r\n]+/)) if (line.trim().length >= 8) found.add(line.trim());
  }
  return [...found];
}

// Every value that must not appear: "redact" in sim.json first, so a limit never drops one, then env files and secret headers.
export function collectSecrets(root, { manifest = {}, scenarios = [] } = {}) {
  const services = Object.keys(manifest?.services ?? {});
  const found = [];
  const add = (v) => {
    if (typeof v !== 'string' || v.length < MIN_LENGTH || v.includes(HIDDEN)) return;
    found.push(v, ...linesOf(v));
    if (!v.includes('://')) return;
    for (const password of urlPasswords(v)) if (password.length >= MIN_LENGTH) found.push(password);
    try {
      const { password } = new URL(v);
      if (password.length >= MIN_LENGTH) found.push(password, decodeURIComponent(password));
    } catch {
      // not a URL after all: the whole value is already a pattern
    }
  };
  const listed = manifest?.redact ?? [];
  for (const v of listed) add(v);
  const env = envFiles(root);
  const unread = [...env.unreadable];
  const crowded = new Set();
  const unclearIn = [];
  for (const rel of env.files) {
    let text;
    try {
      const file = join(root, rel);
      if (!statSync(file).isFile() || statSync(file).size > MAX_ENV_BYTES) throw new Error('too large');
      text = readFileSync(file, 'utf8');
    } catch (e) {
      try {
        if (lstatSync(join(root, rel)).isFile() || e.code !== 'ENOENT') unread.push(rel);
      } catch {
        unread.push(rel);
      }
      continue;
    }
    const names = new Set();
    const read = readEnv(text, { shell: rel.split('/').pop() === '.envrc', services, crowded: () => crowded.add(rel), unread: (name) => names.add(name) });
    if (names.size) unclearIn.push({ file: rel, names: [...names] });
    for (const value of read) add(value);
  }
  for (const v of headerValues({ scenarios }, [])) add(v);
  const all = [...new Set(found)];
  return {
    secrets: all.slice(0, MAX_SECRETS),
    dropped: Math.max(0, all.length - MAX_SECRETS),
    skipped: env.skipped,
    unsearched: env.unsearched,
    short: listed.filter((v) => v.length < MIN_LENGTH).length,
    unread,
    crowded: [...crowded],
    unclear: unclearIn,
  };
}

const attempt = (fn) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

// JSON may write any character as \uXXXX: Go does it for & < >, Python for everything outside ASCII.
function unicodeForms(json) {
  const out = [];
  // Some writers put a double quote as \u0022 where JSON.stringify puts \".
  for (const text of new Set([json, json.replaceAll('\\"', '\\u0022')])) {
    out.push(text);
    for (const set of [/[&<>']/g, /[^\x00-\x7f]/g, /[&<>'\u007f-\uffff]/g]) {
      for (const upper of [false, true]) {
        out.push(text.replace(set, (c) => {
          const hex = c.charCodeAt(0).toString(16).padStart(4, '0');
          return `\\u${upper ? hex.toUpperCase() : hex}`;
        }));
      }
    }
  }
  return out;
}

// The ways one value is commonly written again: inside JSON, in a URL, in HTML, and in base64 at any byte offset
// (in "user:secret" the secret does not start on a base64 boundary).
export function variants(secret) {
  const json = JSON.stringify(secret).slice(1, -1);
  const url = attempt(() => encodeURIComponent(secret));
  const out = [secret, json, JSON.stringify(json).slice(1, -1), json.replaceAll('/', '\\/'), ...unicodeForms(json), url, attempt(() => encodeURI(secret)), url?.replaceAll('%20', '+'), url?.replace(/%[0-9A-F]{2}/g, (h) => h.toLowerCase()), secret.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')];
  const bytes = Buffer.from(secret, 'utf8');
  for (let offset = 0; offset < 3; offset++) {
    const whole = Buffer.concat([Buffer.alloc(offset), bytes]).toString('base64');
    // Only the characters made of the secret's own bits, whatever comes before or after it.
    const inner = whole.slice(Math.ceil((offset * 8) / 6), Math.floor(((offset + bytes.length) * 8) / 6));
    for (const b of offset === 0 ? [whole, inner] : [inner]) out.push(b, b.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''));
  }
  return [...new Set(out.filter((v) => typeof v === 'string' && v.length >= MIN_LENGTH))];
}

// A header written out in a log line, whose value is in no list.
const HEADER_LINE = /\b(authorization|proxy-authorization|x-api-key|x-auth-token|set-cookie|cookie)(["']?[ \t]{0,4}[:=][ \t]{0,4}["']?)((?:bearer|basic|token)[ \t]{1,4})?(?![ \t]|(?:bearer|basic|token)[ \t])([^\s"'<>,][^\r\n"'<>,]{5,})/gi;

export function makeRedactor(secrets, services = []) {
  const usable = secrets.filter((s) => s.length >= MIN_LENGTH).slice(0, MAX_SECRETS);
  const buckets = new Map();
  for (const secret of usable) {
    for (const v of variants(secret)) {
      const head = v.slice(0, MIN_LENGTH);
      if (!buckets.has(head)) buckets.set(head, new Map());
      const sizes = buckets.get(head);
      if (!sizes.has(v.length)) sizes.set(v.length, { set: new Set(), ends: new Set() });
      sizes.get(v.length).set.add(v);
      sizes.get(v.length).ends.add(v.charCodeAt(v.length - 1));
    }
  }
  for (const [head, sizes] of buckets) buckets.set(head, [...sizes].sort((a, b) => b[0] - a[0]));
  let count = 0;

  const known = (s, cut = true) => {
    const spans = [];
    for (let i = 0; i + MIN_LENGTH <= s.length; i++) {
      const sizes = buckets.get(s.slice(i, i + MIN_LENGTH));
      if (!sizes) continue;
      // The last character is looked at first: it spares a copy of the text for nearly every length that cannot match.
      const hit = sizes.find(([length, { set, ends }]) => ends.has(s.charCodeAt(i + length - 1)) && set.has(s.slice(i, i + length)));
      if (!hit) continue;
      const last = spans.at(-1);
      if (last && i < last[1]) last[1] = Math.max(last[1], i + hit[0]);
      else spans.push([i, i + hit[0]]);
    }
    // A value cut off in the middle by an earlier length limit leaves its beginning at the very end.
    for (const secret of cut ? usable : []) {
      const from = Math.max(0, s.length - secret.length + 1);
      const window = s.slice(from);
      for (let at = window.indexOf(secret.slice(0, MIN_LENGTH)); at !== -1; at = window.indexOf(secret.slice(0, MIN_LENGTH), at + 1)) {
        if (window.length - at < MIN_CUT) break;
        const begun = window.slice(at);
        // http://localhost:3000 is an address of its own, though a secret one may start with it.
        if (!secret.startsWith(begun) || (begun.includes('://') && ordinary('', begun, services))) continue;
        const start = from + at;
        while (spans.length && spans.at(-1)[0] >= start) spans.pop();
        if (spans.length && spans.at(-1)[1] > start) spans.at(-1)[1] = s.length;
        else spans.push([start, s.length]);
        break;
      }
    }
    if (!spans.length) return s;
    count += spans.length;
    const parts = [];
    let done = 0;
    for (const [a, b] of spans) {
      parts.push(s.slice(done, a), HIDDEN);
      done = b;
    }
    parts.push(s.slice(done));
    return parts.join('');
  };

  const text = (s, cut) => known(s, cut).replace(HEADER_LINE, (_, name, mid, scheme = '') => {
    count++;
    return `${name}${mid}${scheme}${HIDDEN}`;
  });
  // For the scenarios' own words, which nothing cut short on the way here.
  const whole = (s) => text(s, false);

  const deep = (value, depth = 0) => {
    if (typeof value === 'string') return text(value);
    if (typeof value === 'number') return String(value).length >= MIN_LENGTH && known(String(value)) !== String(value) ? HIDDEN : value;
    if (value === null || typeof value !== 'object') return value;
    if (depth > MAX_DEPTH) return '<too deep>';
    if (Array.isArray(value)) return value.map((v) => deep(v, depth + 1));
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [known(k), deep(v, depth + 1)]));
  };

  return { text: (s) => text(s), whole, deep, get count() {
    return count;
  } };
}
