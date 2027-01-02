// The parts of one changed file: what to replace in it to undo each.
import type { Hunk } from '../affected';
import type { Named } from './functions';

export type Part = {
  // The lines of the file as it is now that the part is about.
  readonly line: number;
  readonly endLine: number;
  // What undoing it replaces, as offsets into that file.
  readonly start: number;
  readonly end: number;
  readonly replacement: string;
  readonly kind: 'lines' | 'emptied';
};

// The parts must not overlap, which those of one file never do.
export const undo = (current: string, parts: readonly Part[]): string => {
  const inOrder = [...parts].sort((left, right) => left.start - right.start);
  const kept = inOrder.map(
    (part, at) => current.slice(inOrder[at - 1]?.end ?? 0, part.start) + part.replacement,
  );
  return kept.join('') + current.slice(inOrder.at(-1)?.end ?? 0);
};

export const linesWithEnds = (text: string): readonly string[] =>
  text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

type File = {
  readonly lines: readonly string[];
  readonly before: readonly string[];
  // The offset at which each line starts.
  readonly offset: (line: number) => number;
};

// With `core.autocrlf` git keeps LF where the disk has CRLF, and the lines it leaves alone show it.
const isConverted = (base: string, current: string, hunks: readonly Hunk[]): boolean => {
  if (base.includes('\r')) return false;
  const changed = new Set(
    hunks.flatMap(({ at, count }) => Array.from({ length: count }, (_, index) => at + index)),
  );
  return linesWithEnds(current).some((line, at) => !changed.has(at + 1) && line.endsWith('\r\n'));
};

const fileOf = (base: string, current: string, hunks: readonly Hunk[]): File => {
  const lines = linesWithEnds(current);
  const offsets = lines.reduce<number[]>(
    (found, line) => {
      found.push((found.at(-1) ?? 0) + line.length);
      return found;
    },
    [0],
  );
  const kept = linesWithEnds(base);
  const before = isConverted(base, current, hunks)
    ? kept.map((line) => line.replace(/\n$/, '\r\n'))
    : kept;
  return { lines, before, offset: (line) => offsets[line - 1] ?? current.length };
};

// A last line that only got its line break did not change. The new lines came after it.
const trimmed = (file: File, hunk: Hunk): Hunk => {
  const removed = file.before[hunk.oldAt - 1] ?? '';
  const added = file.lines[hunk.at - 1] ?? '';
  const isSame = added === `${removed}\n` || added === `${removed}\r\n`;
  if (hunk.oldCount !== 1 || hunk.count < 2 || removed.endsWith('\n') || !isSame) return hunk;
  return { oldAt: hunk.oldAt, oldCount: 0, at: hunk.at + 1, count: hunk.count - 1 };
};

// A block that took lines out is put back whole. With no lines of its own it goes after line `at`.
const replaced = (file: File, { oldAt, oldCount, at, count }: Hunk): Part => {
  const from = count === 0 ? at + 1 : at;
  return {
    line: Math.max(at, 1),
    endLine: Math.max(at + count - 1, at, 1),
    start: file.offset(from),
    end: file.offset(from + count),
    replacement: file.before.slice(oldAt - 1, oldAt - 1 + oldCount).join(''),
    kind: 'lines',
  };
};

// The lines from `from` up to `to`, or nothing when they are all blank.
const added = (file: File, from: number, to: number): readonly Part[] => {
  const lines = file.lines.slice(from - 1, to - 1);
  const first = lines.findIndex((line) => line.trim() !== '');
  if (first < 0) return [];
  const span = { start: file.offset(from), end: file.offset(to), replacement: '' };
  return [{ ...span, line: from + first, endLine: to - 1, kind: 'lines' }];
};

const emptied = ({ line, endLine, start, end, empty }: Named): Part => ({
  line,
  endLine,
  start,
  end,
  replacement: empty,
  kind: 'emptied',
});

// A block that only added lines, split where each new function starts and ends.
const split = (file: File, { at, count }: Hunk, functions: readonly Named[]): readonly Part[] => {
  const last = at + count - 1;
  const inside = functions.filter(({ line, endLine }) => line >= at && endLine <= last);
  const between = inside.flatMap((named, index) => [
    ...added(file, (inside[index - 1]?.endLine ?? at - 1) + 1, named.line),
    emptied(named),
  ]);
  return [...between, ...added(file, (inside.at(-1)?.endLine ?? at - 1) + 1, last + 1)];
};

type Change = {
  readonly base: string;
  readonly current: string;
  readonly hunks: readonly Hunk[];
  readonly functions: readonly Named[];
};

export const partsOf = ({ base, current, hunks, functions }: Change): readonly Part[] => {
  const file = fileOf(base, current, hunks);
  return hunks
    .map((hunk) => trimmed(file, hunk))
    .flatMap((hunk) =>
      hunk.oldCount === 0 ? split(file, hunk, functions) : [replaced(file, hunk)],
    );
};
