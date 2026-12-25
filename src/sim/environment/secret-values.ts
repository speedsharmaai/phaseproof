// What a value from any source adds to the list of what must not appear.
import { HIDDEN, MAX_NESTING, MIN_LENGTH } from '../../kernel';
import { unescaped } from './env-text';
import { urlPasswords } from './secret-parts';

const SECRET_HEADER = /authorization|cookie|token|api[-_]?key|secret|signature|session/i;
const PEM_MARK = /-----(?:BEGIN|END) [^-\r\n]*-----/g;

const linesIn = (text: string): readonly string[] => {
  const body = text.replace(PEM_MARK, ' ');
  const isKey = body !== text;
  if (!/[\r\n]/.test(text) && (!isKey || /\\[nr]/.test(text))) return [];
  // A key may also be indented, or have spaces where its line ends were.
  return body
    .split(isKey ? /\s+/ : /[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 8);
};

// The lines of a value an app may print one by one: a key, written with real newlines or with "\n"
// once or twice over.
export const linesOf = (value: string): string[] => {
  // In C:\new\temp the "\n" is no newline.
  if (/^[A-Za-z]:\\/.test(value)) return [...new Set(linesIn(value))];
  const once = unescaped(value);
  return [...new Set([value, once, unescaped(once)].flatMap(linesIn))];
};

const passwordOfUrl = (value: string): readonly string[] => {
  // Not a URL after all: the whole value is already a pattern.
  if (!URL.canParse(value)) return [];
  const { password } = new URL(value);
  if (password.length < MIN_LENGTH) return [];
  try {
    return [password, decodeURIComponent(password)];
  } catch (error) {
    // Its "%" encodes nothing. The password as written is taken from the text itself.
    if (!(error instanceof URIError)) throw error;
    return [];
  }
};

// The value, its lines and the password it carries, or nothing when it is too short to hide.
export const hideable = (value: unknown): readonly string[] => {
  if (typeof value !== 'string' || value.length < MIN_LENGTH || value.includes(HIDDEN)) return [];
  const lines = linesOf(value);
  if (!value.includes('://')) return [value, ...lines];
  const written = urlPasswords(value).filter((password) => password.length >= MIN_LENGTH);
  return [value, ...lines, ...written, ...passwordOfUrl(value)];
};

const headerValue = (name: string, value: string): readonly string[] => {
  const bare = value.replace(/^\s*(bearer|basic|token)\s+/i, '');
  const cookies = /cookie/i.test(name)
    ? value.split(';').map((pair) => pair.slice(pair.indexOf('=') + 1).trim())
    : [];
  return [value, bare, ...cookies];
};

const fromHeaders = (headers: object): readonly string[] =>
  Object.entries(headers).flatMap(([name, value]) => {
    if (!SECRET_HEADER.test(name)) return [];
    const values = [value].flat().filter((one) => typeof one === 'string');
    return values.flatMap((one) => headerValue(name, one));
  });

// The secret headers anywhere in a value, down to MAX_NESTING levels. What lies deeper is not read.
export const headerValues = (value: unknown, depth = 0): readonly string[] => {
  if (depth > MAX_NESTING || value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]: [string, unknown]) => {
    const isHeaders =
      key.toLowerCase() === 'headers' && child !== null && typeof child === 'object';
    return [...(isHeaders ? fromHeaders(child) : []), ...headerValues(child, depth + 1)];
  });
};
