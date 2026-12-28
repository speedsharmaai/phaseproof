// The `**Name:**` lines of a phase's scope.md.
import { visibleText } from '../kernel';

const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;

const heading = (name: string): string => `^\\*\\*${name}:\\*\\*[ \\t]*(.*)$`;

// The bulleted list at the start of a region, after any blank lines.
const bulletsIn = (region: readonly string[]): readonly string[] => {
  const first = region.findIndex((line) => line.trim());
  if (first === -1) return [];
  const list = region.slice(first);
  const end = list.findIndex((line) => !BULLET.test(line));
  return list.slice(0, end === -1 ? list.length : end).map((line) => line.replace(BULLET, ''));
};

type Entry = { readonly value: string; readonly bullets: () => readonly string[] };

// Every line with this heading, with what follows it on the line and under it.
const entries = (text: string | null | undefined, name: string): readonly Entry[] => {
  const lines = visibleText(text ?? '').split('\n');
  const head = new RegExp(heading(name));
  const found = lines.flatMap((line, at) => {
    const match = head.exec(line);
    return match ? [{ at, value: match[1] ?? '' }] : [];
  });
  // What is under a heading ends before the next one, so each line is read once however many
  // headings there are.
  return found.map(({ at, value }, index) => ({
    value,
    bullets: () => bulletsIn(lines.slice(at + 1, found[index + 1]?.at)),
  }));
};

// "src/a.js (the reason)" names src/a.js. The note runs from the first bracket after a space to the
// end of the line.
const withoutNote = (value: string): string => {
  if (!value.endsWith(')')) return value;
  const from = Math.max(value.search(/(?<!.).*$/) - 1, 0);
  const space = value.slice(from).search(/\s\(/);
  return space === -1 ? value : value.slice(0, from + space).trimEnd();
};

const cleanPath = (value: string): string =>
  withoutNote(value.trim().replace(/^`|`$/g, '')).replace(/^`|`$/g, '').replace(/^\.\//, '').trim();

const isSomething = (value: string): boolean => Boolean(value) && value.toLowerCase() !== 'none';

// A list of paths: comma separated after the heading, or one per bullet under it.
export const scopeList = (text: string | null | undefined, name: string): string[] =>
  entries(text, name)
    .flatMap(({ value, bullets }) => [...value.split(','), ...(value.trim() ? [] : bullets())])
    .map(cleanPath)
    .filter(isSomething);

// Commands: the whole of the line after the heading, or one per bullet under it.
export const scopeCommands = (text: string | null | undefined, name: string): string[] =>
  entries(text, name)
    .flatMap(({ value, bullets }) => (value.trim() ? [value] : bullets()))
    .map((command) =>
      command
        .trim()
        .replace(/^`([^`]*)`$/, '$1')
        .trim(),
    )
    .filter(isSomething);

export const scopeField = (text: string | null | undefined, name: string): string | null => {
  const match = new RegExp(heading(name), 'm').exec(visibleText(text ?? ''));
  return match ? (match[1] ?? '').trim() : null;
};

export type Budget = { readonly lines: number | null; readonly files: number | null };

const amount = (value: string, unit: string): number | null => {
  const pattern = `(\\d[\\d,_]*(?:\\.\\d+)?)\\s*(k)?\\s*(?:${unit})\\b`;
  const match = new RegExp(pattern, 'i').exec(value);
  if (!match) return null;
  const number = Number((match[1] ?? '').replace(/[,_]/g, '')) * (match[2] ? 1000 : 1);
  return Number.isFinite(number) ? Math.round(number) : null;
};

export const budgetOf = (value: string): Budget | null => {
  const lines = amount(value, 'lines?|loc');
  const files = amount(value, 'files?');
  return lines !== null || files !== null ? { lines, files } : null;
};
