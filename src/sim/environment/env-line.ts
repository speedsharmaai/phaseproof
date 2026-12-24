// One line of an env file: what is quoted on it, where its comment starts and where assignments
// may begin.
export const MAX_PER_LINE = 50;

export const QUOTES: ReadonlySet<string> = new Set(['"', "'", '`']);

// The lookbehind keeps the search linear: a name is tried once, from where it starts.
const NAMED_VALUE = /(?<![A-Za-z0-9_.-])[A-Za-z_][A-Za-z0-9_.-]*\+?=/g;
const DECLARES =
  /(?:^|[\s;&|({])(?:export|declare|local|readonly|typeset)(?:[ \t]+-[A-Za-z]+)*[ \t]+$/;
const DECLARES_REACH = 60;

// [opening, closing] places.
export type Pair = readonly [number, number];

export type Line = {
  readonly text: string;
  // The quoted parts that do close.
  readonly pairs: readonly Pair[];
  // 1 for each character from an opening quote to its closing one.
  readonly inQuotes: Uint8Array;
};

type Open = { readonly quote: string; readonly from: number };

type Scan = { open: Open | null; skip: number };

type Mark = { readonly char: string; readonly index: number };

// Answers the pair the mark closes, if it closes one.
const passQuote = (scan: Scan, { char, index }: Mark): Pair | null => {
  const { open } = scan;
  if (char === '\\' && open?.quote !== "'") Object.assign(scan, { skip: index + 1 });
  else if (open?.quote === char) {
    Object.assign(scan, { open: null });
    return [open.from, index];
  } else if (!open && QUOTES.has(char)) {
    Object.assign(scan, { open: { quote: char, from: index } });
  }
  return null;
};

const quotedPairs = (text: string): readonly Pair[] => {
  const found: Pair[] = [];
  const scan: Scan = { open: null, skip: -1 };
  for (const { 0: char, index } of text.matchAll(/["'`\\]/g)) {
    // What a backslash stands before means nothing.
    const pair = index === scan.skip ? null : passQuote(scan, { char, index });
    if (pair) found.push(pair);
  }
  return found;
};

export const readLine = (text: string): Line => {
  const pairs = quotedPairs(text);
  const inQuotes = new Uint8Array(text.length);
  for (const [from, to] of pairs) inQuotes.fill(1, from, to + 1);
  return { text, pairs, inQuotes };
};

// A " #" outside quotes starts a comment.
export const commentAt = ({ text, inQuotes }: Line, from = 0): number => {
  for (const { index } of text.matchAll(/\s#/g)) {
    if (index >= from && !inQuotes[index]) return index;
  }
  return text.length;
};

// A quote that starts a word between from and to, and does not close on its line. The one in
// "it's" starts none.
export const opensUnclosed = (
  { text, inQuotes }: Line,
  { from, to }: { readonly from: number; readonly to: number },
): boolean => {
  for (const { index } of text.matchAll(/(?<=^|[=\s])["'`]/g)) {
    if (index >= from && index < to && !inQuotes[index]) return true;
  }
  return false;
};

// After a space, ";", "&&", "||", "(", "{" or a closing quote. Never inside a word, so the query
// of a URL and a "=" of a base64 value start nothing.
const beginsAt = (text: string, at: number, closed: ReadonlySet<number>): boolean => {
  const before = text.charAt(at - 1);
  if (/[\s;(]/.test(before) || closed.has(at)) return true;
  if (QUOTES.has(before)) {
    return DECLARES.test(text.slice(Math.max(0, at - DECLARES_REACH), at - 1));
  }
  if (before === '{') return text[at - 2] !== '$';
  return (before === '&' || before === '|') && text[at - 2] === before;
};

// Where assignments may begin on a line, after its own start.
export const nextStarts = (line: Line): readonly number[] => {
  const closed = new Set(line.pairs.map(([, to]) => to + 1));
  const comment = commentAt(line);
  const found: number[] = [];
  for (const { index } of line.text.matchAll(NAMED_VALUE)) {
    if (index > comment) break;
    if (!index || !beginsAt(line.text, index, closed)) continue;
    found.push(index);
    if (found.length === MAX_PER_LINE) break;
  }
  return found;
};
