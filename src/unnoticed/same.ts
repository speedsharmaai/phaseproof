// Whether two versions of a file differ only in comments and formatting.
import type { Token } from './tokens';

// A line break after these, or before `++` and `--`, ends the statement.
const ENDS_LINE: ReadonlySet<string> = new Set([
  'return',
  'throw',
  'break',
  'continue',
  'yield',
  'async',
]);

// As JSX reads it: the spaces around line breaks are not there, and an empty line is nothing.
const elementText = (text: string): string => {
  const lines = text.split(/\r\n|\n|\r/);
  return lines
    .map((line, at) => {
      const left = at === 0 ? line : line.replace(/^[ \t]+/, '');
      return at === lines.length - 1 ? left : left.replace(/[ \t]+$/, '');
    })
    .filter((line) => line !== '')
    .join(' ');
};

// `[1,]` and `f(a,)` lose the comma. The hole in `[1,,]` does not.
const isTrailingComma = (tokens: readonly Token[], at: number): boolean =>
  tokens[at]?.text === ',' &&
  [')', ']', '}'].includes(tokens[at + 1]?.text ?? '') &&
  ![',', '['].includes(tokens[at - 1]?.text ?? '');

// Where a line break is part of what the code says.
const isBreak = (token: Token, last: Token | undefined): boolean =>
  token.isAfterNewline &&
  (ENDS_LINE.has(last?.text ?? '') || token.text === '++' || token.text === '--');

const written = (token: Token, last: Token | undefined): string => {
  if (token.kind === 'jsx') return elementText(token.text);
  const text = token.text.replaceAll('\r\n', '\n');
  return isBreak(token, last) ? `\n${text}` : text;
};

export const signature = (tokens: readonly Token[]): string =>
  tokens
    .flatMap((token, at) => {
      if (isTrailingComma(tokens, at)) return [];
      const text = written(token, tokens[at - 1]);
      return text === '' ? [] : [text];
    })
    .join('\u0001');
