// Secrets that sit inside a longer line: name=value, a flag, a field of JSON, a password in a URL.
import { isSecretName } from '../../kernel';
import { MAX_PER_LINE } from './env-line';
import { unescaped } from './env-text';
import type { Crowded } from './env-types';

// name=value inside a value, as a query or a connection string writes it. The value is looked ahead
// at, so the next name is still found.
const PART =
  /(?<![A-Za-z0-9_.-])-*([A-Za-z_][A-Za-z0-9_.-]*)[ \t]?=[ \t]?\\*["']?(?=([^&;"'\r\n]{0,2048}))/g;
// --name value and -name value of a command line.
const FLAG =
  /(?<![A-Za-z0-9_.-])--?([A-Za-z][A-Za-z0-9_.-]*)[ \t]+(?:\\*["']([^"'\r\n]{1,2048})|([^\s"'&;-][^\s"'&;]{0,2047}))/g;
// "name":"value" of JSON, also with its quotes escaped as inside another string.
const JSON_PART = /"([A-Za-z_][A-Za-z0-9_.-]*)\\*"\s*:\s*(\\*)"/g;
// The same for a list: "keys":["a","b"].
const JSON_LIST = /"([A-Za-z_][A-Za-z0-9_.-]*)\\*"\s*:\s*\[([^\]]{0,2048})/g;
// jwt.secret.value, api.key.prod: these say which one it is, not what it is.
const WHICH_ONE =
  /^(?:value|current|default|primary|secondary|active|latest|old|new|prod|production|staging|dev|test|live|v?\d+)$/i;
// Words that only happen to hold "auth", "key", "pin" and the like. A whole value under such a
// name is hidden like any other.
const NOT_SECRET = new Set([
  'author',
  'authors',
  'authsource',
  'authmechanism',
  'pinned',
  'passive',
  'keyboard',
  'monkey',
  'signal',
  'design',
]);
const MAX_STRING = 2048;
// The password of scheme://user:password@host, up to the last "@" before the path. new URL() gives
// up on ${PORT}.
const URL_PASSWORD = /:\/\/[^\s/?#:@]*:([^\s/?#]*)@/g;

const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    // A "%" that encodes nothing.
    if (error instanceof URIError) return text;
    throw error;
  }
};

export const urlPasswords = (text: string): string[] =>
  [...text.matchAll(URL_PASSWORD)].flatMap(([, password = '']) => [password, decoded(password)]);

// The string that starts at from and was opened by a quote with that many backslashes. A quote
// with more of them is part of it.
const jsonString = (line: string, from: number, depth: number): string => {
  const rest = line.slice(from, from + MAX_STRING);
  for (const found of rest.matchAll(/(?<!\\)(\\*)"/g)) {
    if ((found[1]?.length ?? 0) <= depth) return rest.slice(0, found.index);
  }
  return rest;
};

type Wanted = (dotted: string) => boolean;

// Whether the name of a part sounds like a secret, for as many parts as are read on one line.
const wantedOn = (crowded: Crowded): Wanted => {
  const count = { parts: 0 };
  return (dotted) => {
    // In spring.datasource.password the last part says what the value is.
    const names = dotted.split('.');
    const last = names.findLastIndex((name, i) => i === 0 || !WHICH_ONE.test(name));
    const name = names[last] ?? '';
    if (!isSecretName(name) || NOT_SECRET.has(name.toLowerCase().replace(/[_-]/g, ''))) {
      return false;
    }
    Object.assign(count, { parts: count.parts + 1 });
    if (count.parts <= MAX_PER_LINE) return true;
    crowded();
    return false;
  };
};

// It may end at the "&" or ";" only, or sooner: host=db password=x dbname=y.
const assigned = (line: string, wanted: Wanted): readonly string[] =>
  [...line.matchAll(PART)].flatMap(([, name = '', rest = '']) => {
    if (!wanted(name)) return [];
    return [rest, rest.split(/[\s,}]/, 1)[0] ?? ''].flatMap((value) => {
      const raw = value.trim().replace(/(?<!\\)\\+$/, '');
      return [raw, decoded(raw)];
    });
  });

const flagged = (line: string, wanted: Wanted): readonly string[] =>
  [...line.matchAll(FLAG)].flatMap(([, name = '', inQuotes, bare = '']) =>
    wanted(name) ? [inQuotes ?? bare] : [],
  );

const fields = (line: string, wanted: Wanted): readonly string[] =>
  [...line.matchAll(JSON_PART)].flatMap((found) => {
    const [whole, name = '', slashes = ''] = found;
    if (!wanted(name)) return [];
    const raw = jsonString(line, found.index + whole.length, slashes.length);
    return [raw, unescaped(raw), unescaped(unescaped(raw))];
  });

const listed = (line: string, wanted: Wanted): readonly string[] =>
  [...line.matchAll(JSON_LIST)].flatMap(([, name = '', items = '']) =>
    wanted(name) ? items.split(/[\s",\\]+/).filter(Boolean) : [],
  );

// The values of the parts whose own name sounds like a secret: name=value raw and URL-decoded,
// "name":"value" raw and unescaped.
export const secretParts = (line: string, crowded: Crowded = () => {}): string[] => {
  const wanted = wantedOn(crowded);
  // In this order: how many parts of a line are read is counted across all four.
  return [
    ...assigned(line, wanted),
    ...flagged(line, wanted),
    ...fields(line, wanted),
    ...listed(line, wanted),
  ];
};
