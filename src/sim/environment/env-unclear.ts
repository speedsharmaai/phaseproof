// A value written in a way the readings may get wrong, so the report names its variable instead of
// staying silent.

export type Extent = {
  // Where the next assignment starts.
  readonly end: number;
  // The file is run by a shell, not read as KEY=value.
  readonly shell: boolean;
};

// isEscaped: a backslash stands before it.
type At = {
  readonly text: string;
  readonly char: string;
  readonly index: number;
  readonly isEscaped: boolean;
};

// True or false ends the look; null goes on.
type Verdict = boolean | null;

// Only these can change the answer: between them nothing happens.
const MARKS = /\\[\s\S]|["'`$\\#<>\n]/g;

type Marks = RegExpStringIterator<RegExpExecArray>;

// Each character of a mark by itself, also the two of an escape.
const charsOf = (text: string, { 0: mark, index }: RegExpExecArray): readonly At[] => {
  const first = { text, char: mark.charAt(0), index, isEscaped: false };
  if (mark.length === 1) return [first];
  return [first, { text, char: mark.charAt(1), index: index + 1, isEscaped: true }];
};

const isSubstitution = ({ text, char, index }: At): boolean =>
  char === '`' || (char === '$' && text[index + 1] === '(');

const afterClosing = ({ text, index }: At): Verdict => {
  const next = text[index + 1];
  return next !== undefined && !/[\s;&|)]/.test(next) ? true : null;
};

// undefined: the quote is still open.
const quotedAt = (at: At, quote: string): Verdict | undefined => {
  if (quote !== "'") {
    if (at.isEscaped) return undefined;
    if (isSubstitution(at)) return true;
  }
  return at.char === quote ? afterClosing(at) : undefined;
};

// Reads on to the quote that closes this one.
const inQuote = (marks: Marks, text: string, quote: string): Verdict => {
  for (const mark of marks) {
    for (const at of charsOf(text, mark)) {
      const verdict = quotedAt(at, quote);
      if (verdict !== undefined) return verdict;
    }
  }
  return null;
};

const isOver = ({ text, char, index }: At, end: number): boolean =>
  index >= end || char === '\n' || (char === '#' && /\s/.test(text.charAt(index - 1)));

// A .env reader takes these as part of the value, which is then hidden whole.
const isShellSyntax = ({ text, char, index }: At): boolean => {
  if (char === '\\') return true;
  const isRedirect = char === '>' || char === '<';
  return isRedirect && index > 0 && !/\s/.test(text.charAt(index - 1));
};

// A quote opens a value when it starts it. A shell reads one anywhere, and one inside a word
// joins two parts, which the readings do not follow. Answers the quote that was opened.
const opening = ({ text, char, index }: At, shell: boolean): Verdict | string => {
  if ((char !== '"' && char !== "'") || (!shell && index)) return null;
  if (index && !/\s/.test(text.charAt(index - 1))) return true;
  return char;
};

const outside = (at: At, { end, shell }: Extent): Verdict | string => {
  const { text, char, index } = at;
  if (isOver(at, end)) return false;
  if (isSubstitution(at) || (char === '$' && text[index + 1] === "'")) return true;
  if (shell && isShellSyntax(at)) return true;
  return opening(at, shell);
};

// text runs from the value's first character; it is looked at up to the next assignment (end), a
// comment or the end of its line.
export const unclear = (text: string, end = text.length, shell = true): boolean => {
  const marks = text.matchAll(MARKS);
  for (const mark of marks) {
    for (const at of charsOf(text, mark)) {
      const found = outside(at, { end, shell });
      // inQuote reads on from the same marks.
      const verdict = typeof found === 'string' ? inQuote(marks, text, found) : found;
      if (verdict !== null) return verdict;
    }
  }
  return false;
};
