// A quoted scalar that fills the start of a text. In single quotes '' is one quote, in double
// quotes a backslash escapes.
import { bad } from './node';

const QUOTED = /^(?:"([^"\\]*(?:\\[\s\S][^"\\]*)*)"|'([^']*(?:''[^']*)*)'(?!'))/;

const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t' };

export const escaped = (character: string): string => ESCAPES[character] ?? character;

const decode = (double: string | undefined, single: string | undefined): string =>
  double === undefined
    ? (single ?? '').replaceAll("''", "'")
    : double.replace(/\\([\s\S])/g, (_, character: string) => escaped(character));

export const unquote = (text: string, line: number): string => {
  const found = QUOTED.exec(text);
  if (!found) return bad(line, 'a quote that is never closed');
  const [whole, double, single] = found;
  if (text.slice(whole.length).trim()) bad(line, 'text after a closing quote');
  return decode(double, single);
};
