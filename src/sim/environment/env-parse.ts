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

type File = { readonly lines: Lines; readonly settings: Settings; readonly open: Continued };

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
  return { ...at, line, next, following, settings: file.settings, open: file.open };
};

// Every value of every assignment on the line, each name and value once.
const addAll = (position: Position, out: Found[]): void => {
  const seen = new Set<string>();
  const after = { index: 0 };
  for (const start of [0, ...position.next.slice(0, MAX_PER_LINE - 1)]) {
    for (const [name, value] of valuesAt(position, start, after)) {
      const id = `${name}=${value}`;
      if (!seen.has(id)) out.push([name, value]);
      seen.add(id);
    }
  }
};

const readRow = (file: File, i: number, out: Found[]): void => {
  const text = file.lines[i] ?? '';
  const { open, settings } = file;
  const inside = i <= open.until;
  const closes = inside && i === open.until ? open.at : -1;
  if (!inside && isComment(text)) return;
  const line = readLine(text);
  tell(line, { inside, closes }, settings);
  if (isComment(text)) return;
  addAll(positionOf(file, line, { i, inside, closes }), out);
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
    open: { until: -1, at: 0 },
  };
  const out: Found[] = [];
  for (const i of file.lines.keys()) readRow(file, i, out);
  return out;
};
