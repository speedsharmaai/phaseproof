// A value written in a way the readings may get wrong, so the report names its variable instead of
// staying silent.

export type Extent = {
  // Where the next assignment starts.
  readonly end: number;
  // The file is run by a shell, not read as KEY=value.
  readonly shell: boolean;
};

type Scan = { quote: string | null; skip: number };

type At = { readonly text: string; readonly char: string; readonly index: number };

// True or false ends the look; null goes on.
type Verdict = boolean | null;

const isSubstitution = ({ text, char, index }: At): boolean =>
  char === '`' || (char === '$' && text[index + 1] === '(');

const afterClosing = (scan: Scan, { text, index }: At): Verdict => {
  Object.assign(scan, { quote: null });
  const next = text[index + 1];
  return next !== undefined && !/[\s;&|)]/.test(next) ? true : null;
};

const inQuote = (scan: Scan, at: At): Verdict => {
  const { char, index } = at;
  if (scan.quote !== "'") {
    if (char === '\\') Object.assign(scan, { skip: index + 1 });
    else if (isSubstitution(at)) return true;
  }
  return char === scan.quote ? afterClosing(scan, at) : null;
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
// joins two parts, which the readings do not follow.
const opening = (scan: Scan, { text, char, index }: At, shell: boolean): Verdict => {
  if ((char !== '"' && char !== "'") || (!shell && index)) return null;
  if (index && !/\s/.test(text.charAt(index - 1))) return true;
  Object.assign(scan, { quote: char });
  return null;
};

const outside = (scan: Scan, at: At, { end, shell }: Extent): Verdict => {
  const { text, char, index } = at;
  if (isOver(at, end)) return false;
  if (isSubstitution(at) || (char === '$' && text[index + 1] === "'")) return true;
  if (shell && isShellSyntax(at)) return true;
  return opening(scan, at, shell);
};

// text runs from the value's first character; it is looked at up to the next assignment (end), a
// comment or the end of its line.
export const unclear = (text: string, end = text.length, shell = true): boolean => {
  const scan: Scan = { quote: null, skip: -1 };
  // Only these can change the answer: between them nothing happens.
  for (const { 0: char, index } of text.matchAll(/["'`$\\#<>\n]/g)) {
    if (index === scan.skip) continue;
    const at = { text, char, index };
    const verdict = scan.quote ? inQuote(scan, at) : outside(scan, at, { end, shell });
    if (verdict !== null) return verdict;
  }
  return false;
};
