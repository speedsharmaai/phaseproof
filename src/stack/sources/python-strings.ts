// Python lines with every string made empty and every comment cut, so that only code is left.

// A string that is closed on its line: in three quotes, or in one.
const CLOSED = [
  '"""[\\s\\S]*?"""',
  "'''[\\s\\S]*?'''",
  '"(?!"")[^"\\\\]*(?:\\\\[\\s\\S][^"\\\\]*)*"',
  "'(?!'')[^'\\\\]*(?:\\\\[\\s\\S][^'\\\\]*)*'",
].join('|');

const STRING = new RegExp(CLOSED, 'g');

// The start of a line, up to a comment or a string that the line leaves open.
const READABLE = new RegExp(`^(?:[^"'#]+|${CLOSED})*`);

// The end of a string that a `\` carried over.
const TAILS: Readonly<Record<string, RegExp>> = {
  '"': /^[^"\\]*(?:\\[\s\S][^"\\]*)*("|\\)?/,
  "'": /^[^'\\]*(?:\\[\s\S][^'\\]*)*('|\\)?/,
};

// The quotes that are still open where a line ends.
type Open = string | null;

type Line = { readonly code: string; readonly open: Open };

type Rest = { readonly rest: string; readonly open: Open };

const afterThree = (line: string, quotes: string): Rest => {
  const end = line.indexOf(quotes);
  return end < 0 ? { rest: '', open: quotes } : { rest: line.slice(end + 3), open: null };
};

// What is left of a line after the string that was open before it, or nothing when it goes on.
const afterOpen = (line: string, open: Open): Rest => {
  if (open === null) return { rest: line, open };
  if (open.length === 3) return afterThree(line, open);
  const found = TAILS[open]?.exec(line);
  if (found?.[1] === '\\') return { rest: '', open };
  return { rest: line.slice(found?.[0].length ?? 0), open: null };
};

// What a string that is not closed on its line leaves open: three quotes always, one quote only
// when the line ends with `\`.
const openedBy = (string: string): Open => {
  const [quote = ''] = string;
  if (string.startsWith(quote.repeat(3))) return quote.repeat(3);
  return TAILS[quote]?.exec(string.slice(1))?.[1] === '\\' ? quote : null;
};

const codeOf = (line: string): Line => {
  // Most lines have neither a string nor a comment.
  if (!/["'#]/.test(line)) return { code: line, open: null };
  const read = READABLE.exec(line)?.[0] ?? '';
  const code = read.replace(STRING, '""');
  const stop = line.charAt(read.length);
  if (stop === '' || stop === '#') return { code, open: null };
  return { code: `${code}""`, open: openedBy(line.slice(read.length)) };
};

export const withoutStrings = (lines: readonly string[]): readonly string[] => {
  const code: string[] = [];
  lines.reduce((before: Open, line) => {
    const { rest, open } = afterOpen(line, before);
    if (open !== null) {
      code.push('');
      return open;
    }
    const read = codeOf(rest);
    code.push(read.code);
    return read.open;
  }, null);
  return code;
};
