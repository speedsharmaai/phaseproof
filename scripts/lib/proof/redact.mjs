// Takes secrets out of everything a report shows. It works on text only: it cannot see inside a screenshot or a video.
import { lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const HIDDEN = '<redacted>';
export const MIN_LENGTH = 6;
const MAX_ENV_BYTES = 256 * 1024;
const MAX_ENV_FILES = 50;
const MAX_SECRETS = 2000;
const MAX_DEPTH = 100;
const ENV_FILE = /^\.env(\..*)?$|\.env$|^\.envrc$/;
const SKIP_DIRS = new Set(['node_modules', '.git', '.phaseproof', 'vendor', 'dist', 'build']);

// The one exception to "every env value of 6 characters or more is a pattern": an ordinary setting under an ordinary name.
// Both halves must hold, so anything that is named like a secret, or is not one of these exact values, is still hidden.
const SECRET_NAME = /secret|token|pass|pwd|key|auth|cred|cookie|sig|salt|private|session|dsn|pin|otp/i;
const ORDINARY = new Set(['production', 'development', 'staging', 'testing', 'localhost', '127.0.0.1', '0.0.0.0', 'enabled', 'disabled', 'warning', 'verbose', 'silent', 'console']);
export function ordinary(name, value, services = []) {
  if (SECRET_NAME.test(name)) return false;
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

// KEY=value lines, with "export", quotes, comments after unquoted values and quoted values over several lines.
export function parseEnv(text) {
  const out = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:](.*)$/.exec(lines[i]);
    if (!m) continue;
    let value = m[2].trim();
    const quote = value[0];
    if (quote === '"' || quote === "'") {
      let end = value.indexOf(quote, 1);
      const parts = [value.slice(1)];
      while (end === -1 && i + 1 < lines.length) {
        parts.push(lines[++i]);
        end = lines[i].indexOf(quote);
      }
      value = parts.join('\n');
      const close = value.lastIndexOf(quote);
      if (close !== -1) value = value.slice(0, close);
      if (quote === '"') value = value.replaceAll('\\n', '\n');
    } else {
      const comment = value.indexOf(' #');
      if (comment !== -1) value = value.slice(0, comment).trim();
    }
    out.push([m[1], value]);
  }
  return out;
}

export function envFiles(root) {
  const found = [];
  const todo = [['', 0]];
  while (todo.length && found.length < MAX_ENV_FILES) {
    const [rel, depth] = todo.pop();
    let entries;
    try {
      entries = readdirSync(join(root, rel), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (depth < 4 && !SKIP_DIRS.has(e.name)) todo.push([path, depth + 1]);
      } else if (ENV_FILE.test(e.name) && found.length < MAX_ENV_FILES) found.push(path);
    }
  }
  return found.sort();
}

const SECRET_HEADER = /authorization|cookie|token|api[-_]?key|secret|signature|session/i;

function headerValues(value, found, depth = 0) {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') return found;
  for (const [key, child] of Object.entries(value)) {
    if (key.toLowerCase() === 'headers' && child !== null && typeof child === 'object') {
      for (const [name, v] of Object.entries(child)) {
        if (!SECRET_HEADER.test(name) || typeof v !== 'string') continue;
        found.push(v, v.replace(/^\s*(bearer|basic|token)\s+/i, ''));
        if (/cookie/i.test(name)) for (const pair of v.split(';')) found.push(pair.slice(pair.indexOf('=') + 1).trim());
      }
    }
    headerValues(child, found, depth + 1);
  }
  return found;
}

// Every value that must not appear: env files, secret headers the scenarios send, and "redact" in sim.json.
export function collectSecrets(root, { manifest = {}, scenarios = [] } = {}) {
  const services = Object.keys(manifest?.services ?? {});
  const found = [];
  const unread = [];
  const add = (v) => {
    if (typeof v !== 'string' || v.length < MIN_LENGTH || v.includes(HIDDEN)) return;
    found.push(v);
    if (v.includes('\n')) for (const line of v.split('\n')) if (line.length >= 12) found.push(line);
    if (!v.includes('://')) return;
    try {
      const { password } = new URL(v);
      if (password.length >= MIN_LENGTH) found.push(password, decodeURIComponent(password));
    } catch {
      // not a URL after all: the whole value is already a pattern
    }
  };
  for (const rel of envFiles(root)) {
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
    for (const [name, value] of parseEnv(text)) if (!ordinary(name, value, services)) add(value);
  }
  for (const v of headerValues({ scenarios }, [])) add(v);
  for (const v of manifest?.redact ?? []) add(v);
  return { secrets: [...new Set(found)], unread };
}

const attempt = (fn) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

// The ways one value is commonly written again: inside JSON, in a URL, in HTML, and in base64 at any byte offset
// (in "user:secret" the secret does not start on a base64 boundary).
export function variants(secret) {
  const json = JSON.stringify(secret).slice(1, -1);
  const url = attempt(() => encodeURIComponent(secret));
  const out = [secret, json, JSON.stringify(json).slice(1, -1), json.replaceAll('/', '\\/'), url, attempt(() => encodeURI(secret)), url?.replaceAll('%20', '+'), url?.replace(/%[0-9A-F]{2}/g, (h) => h.toLowerCase()), secret.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')];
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

export function makeRedactor(secrets) {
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

  const known = (s) => {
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
    for (const secret of usable) {
      const from = Math.max(0, s.length - secret.length + 1);
      const window = s.slice(from);
      for (let at = window.indexOf(secret.slice(0, MIN_LENGTH)); at !== -1; at = window.indexOf(secret.slice(0, MIN_LENGTH), at + 1)) {
        if (!secret.startsWith(window.slice(at))) continue;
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

  const text = (s) => known(s).replace(HEADER_LINE, (_, name, mid, scheme = '') => {
    count++;
    return `${name}${mid}${scheme}${HIDDEN}`;
  });

  const deep = (value, depth = 0) => {
    if (typeof value === 'string') return text(value);
    if (typeof value === 'number') return String(value).length >= MIN_LENGTH && known(String(value)) !== String(value) ? HIDDEN : value;
    if (value === null || typeof value !== 'object') return value;
    if (depth > MAX_DEPTH) return '<too deep>';
    if (Array.isArray(value)) return value.map((v) => deep(v, depth + 1));
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [known(k), deep(v, depth + 1)]));
  };

  return { text, deep, get count() {
    return count;
  } };
}
