// The text of one value in an env file, read every way another reader might mean it.
import type { Lines } from './env-types';

export const MAX_QUOTED_LINES = 200;

const SEPARATOR = /[\s;&|]/;
// The word export, or a run that cannot be part of it or of what separates, or one character.
const PIECE = /(?<![A-Za-z0-9_.-])export|[^\s;&|e]+|[\s\S]/g;
const ESCAPED: Readonly<Record<string, string>> = { n: '\n', t: '\t', r: '\r', '\n': '' };
// Far enough past the longest word that a cut through it cannot reach the answer.
const MARGIN = 6;
// Only the end of a long text is looked at, a longer end each time it is all separators.
const REACHES = [64, 4096, Infinity] as const;

export const unescaped = (value: string): string =>
  value.replace(/\\(.)/gs, (_, char: string) => ESCAPED[char] ?? char);

const isJoining = (piece: string): boolean => piece === 'export' || SEPARATOR.test(piece);

// Where the text of one assignment ends before what joins it to the next, if it can be told from
// the last `reach` characters.
const endWithin = (text: string, reach: number): number | null => {
  const from = Math.max(0, text.length - reach);
  const pieces = new RegExp(PIECE);
  Object.assign(pieces, { lastIndex: from });
  const found = [...text.matchAll(pieces)];
  const last = found.findLast((piece) => !isJoining(piece[0]));
  if (from === 0) return last ? last.index + last[0].length : 0;
  return last && last.index > from + MARGIN ? last.index + last[0].length : null;
};

// The text of one assignment without what joins it to the next: spaces, ; & | and the word
// export.
export const beforeNext = (text: string): string => {
  for (const reach of REACHES) {
    const end = endWithin(text, reach);
    if (end !== null) return text.slice(0, end).trim();
  }
  return '';
};

// Where the quote that opened just before the text closes, or -1.
export const closing = (text: string, quote: string): number => {
  for (const found of text.matchAll(/\\[\s\S]|["'`]/g)) {
    if (found[0] === quote) return found.index;
  }
  return -1;
};

const unquoted = (value: string): readonly string[] => {
  const comment = value.search(/\s#/);
  const plain = comment === -1 ? value : value.slice(0, comment).trim();
  const cut = plain.indexOf(';');
  return [
    plain,
    value,
    ...(cut > 0 ? [plain.slice(0, cut).trim()] : []),
    ...(plain.includes('\\') ? [unescaped(plain)] : []),
  ];
};

const unfinished = (value: string, quote: string): readonly string[] => {
  const first = value.indexOf(quote, 1);
  return [value.slice(1), value, ...(first === -1 ? [] : [value.slice(1, first)])];
};

type Quoted = { readonly body: string; readonly end: number };

// The quoted value over as many of the following lines as it takes to close. A backslash takes at
// most the line break, so each line can be read by itself.
const quotedBody = (value: string, following: Lines): Quoted | null => {
  const quote = value.charAt(0);
  const lines = [value.slice(1), ...following.slice(0, MAX_QUOTED_LINES)];
  const closes = lines.findIndex((line) => closing(line, quote) !== -1);
  if (closes === -1) return null;
  const body = lines.slice(0, closes + 1).join('\n');
  const last = lines[closes] ?? '';
  return { body, end: body.length - last.length + closing(last, quote) };
};

const closed = (value: string, { body, end }: Quoted): readonly string[] => {
  const quote = value.charAt(0);
  const inner = body.slice(0, end);
  const first = body.indexOf(quote);
  const after = body.slice(end + 1).split('\n')[0] ?? '';
  const goesOn = after.trim() && !/^\s+#|^\s*;/.test(after);
  return [
    inner,
    unescaped(inner),
    ...(first === end ? [] : [body.slice(0, first)]),
    ...(goesOn ? [body.slice(0, body.lastIndexOf(quote)), value] : []),
  ];
};

// Every way the text after "=" may be meant. A reader of env files disagrees with another on
// quotes and comments, so all of them are taken.
export const readings = (rest: string, following: Lines): readonly string[] => {
  const value = rest.trim();
  const quote = value.charAt(0);
  if (quote !== '"' && quote !== "'" && quote !== '`') return unquoted(value);
  const found = quotedBody(value, following);
  return found ? closed(value, found) : unfinished(value, quote);
};
