// KEY=value lines, with "export", quotes, comments, several assignments on a line and quoted values
// over several lines. A value can be given more than once: every reading of it that could be the
// secret.
import { commentAt, MAX_PER_LINE, nextStarts, opensUnclosed, readLine } from './env-line';
import type { Line } from './env-line';
import { MAX_QUOTED_LINES } from './env-text';
import { valuesAt, type Position } from './env-value';
import { ASSIGNMENT, type Found, type Lines, type Reading, type Settings } from './env-types';
import type { Continued } from './env-types';

export type { Found, Reading } from './env-types';

type File = { readonly lines: Lines; readonly settings: Settings };

const isComment = (text: string): boolean => text.trimStart().startsWith('#');

type Inside = { readonly inside: boolean; readonly closes: number };

const tell = (line: Line, { inside, closes }: Inside, settings: Settings): void => {
  const cut = commentAt(line, closes + 1);
  // A " #" after a quote that is still open may be part of the value.
  const runsOn = (inside && closes === -1) || opensUnclosed(line, { from: closes + 1, to: cut });
  const name = ASSIGNMENT.exec(line.text)?.[1] ?? '';
  settings.written(runsOn ? line.text : line.text.slice(0, cut), name);
};

const positionOf = (file: File, line: Line, at: Inside & { readonly i: number }): Position => {
  const next = nextStarts(line);
  // With the one at the start of the line, that is more assignments than are read.
  if (next.length === MAX_PER_LINE) file.settings.crowded();
  const following = file.lines.slice(at.i + 1, at.i + 1 + MAX_QUOTED_LINES);
  return { ...at, line, next, following, settings: file.settings };
};

type RowRead = { readonly values: readonly Found[]; readonly open: Continued };

// Every value of every assignment on the line, each name and value once.
const allOn = (position: Position, open: Continued): RowRead => {
  const found: Found[] = [];
  const starts = [0, ...position.next.slice(0, MAX_PER_LINE - 1)];
  const last = starts.reduce(
    (state, start) => {
      const read = valuesAt(position, start, state);
      found.push(...read.values);
      return read.state;
    },
    { after: 0, open },
  );
  const once = new Map(
    found.map((pair): [string, Found] => [`${pair[0]}=${pair[1]}`, [pair[0], pair[1]]]),
  );
  return { values: [...once.values()], open: last.open };
};

// open: the quoted value an earlier line left open.
const readRow = (file: File, i: number, open: Continued): RowRead => {
  const text = file.lines[i] ?? '';
  const inside = i <= open.until;
  const closes = inside && i === open.until ? open.at : -1;
  if (!inside && isComment(text)) return { values: [], open };
  const line = readLine(text);
  tell(line, { inside, closes }, file.settings);
  if (isComment(text)) return { values: [], open };
  return allOn(positionOf(file, line, { i, inside, closes }), open);
};

export const parseEnv = (
  text: string,
  {
    shell = false,
    crowded = () => {},
    unread = () => {},
    written = () => {},
    assigned = () => {},
  }: Reading = {},
): Found[] => {
  const file = {
    lines: text.replace(/\r\n/g, '\n').split('\n'),
    settings: { shell, crowded, unread, written, assigned },
  };
  const found: Found[] = [];
  [...file.lines.keys()].reduce(
    (open, i) => {
      const row = readRow(file, i, open);
      for (const value of row.values) found.push(value);
      return row.open;
    },
    { until: -1, at: 0 },
  );
  return found;
};
