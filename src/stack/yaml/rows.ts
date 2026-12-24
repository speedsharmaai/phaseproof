// The lines of a document that hold something, with their comments gone.
import { stripComment } from './comment';

export type Row = {
  readonly indent: number;
  readonly text: string;
  readonly line: number;
  readonly hasTab: boolean;
};

const rowOf = (raw: string, line: number): Row | null => {
  const text = raw.replace(/\r$/, '');
  const body = stripComment(text).trimEnd();
  if (!body.trim()) return null;
  return {
    indent: body.length - body.trimStart().length,
    text: body.trimStart(),
    line,
    hasTab: /^ *\t/.test(text),
  };
};

export const rowsOf = (text: string, firstLine: number): readonly Row[] =>
  text.split('\n').flatMap((raw, index) => rowOf(raw, firstLine + index) ?? []);

export const isItem = (text: string): boolean => text === '-' || text.startsWith('- ');
