// The `**Name:**` lines of a phase's scope.md.
import { visibleText } from '../kernel';
import type { Reader } from './parsers';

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

type Entry = {
  readonly value: string;
  readonly region: () => readonly string[];
  readonly bullets: () => readonly string[];
};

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
  return found.map(({ at, value }, index) => {
    const region = (): readonly string[] => lines.slice(at + 1, found[index + 1]?.at);
    return { value, region, bullets: () => bulletsIn(region()) };
  });
};

// "src/a.js (the reason)" names src/a.js. The note runs from the first bracket after a space to the
// end of the line.
const splitNote = (value: string): { readonly path: string; readonly note: string } => {
  const whole = { path: value, note: '' };
  if (!value.endsWith(')')) return whole;
  const from = Math.max(value.search(/(?<!.).*$/) - 1, 0);
  const space = value.slice(from).search(/\s\(/);
  if (space === -1) return whole;
  return { path: value.slice(0, from + space).trimEnd(), note: value.slice(from + space).trim() };
};

const unquoted = (value: string): string => value.replace(/^`|`$/g, '');

// A path as one of these lines writes it, and the reason after it.
export const readerOf = (value: string): Reader => {
  const { path, note } = splitNote(unquoted(value.trim()));
  return {
    path: unquoted(path).replace(/^\.\//, '').trim(),
    reason: note.slice(1, -1).trim() || null,
  };
};

export const cleanPath = (value: string): string => readerOf(value).path;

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

// A heading, another `**Name:**` line or a rule: the text before it has ended.
const STARTS_ANEW = /^(?:#{1,6}\s|\*\*[^*]+:\*\*|[-*_]{3,}\s*$)/;

const isRunOn = (line: string): boolean => Boolean(line.trim()) && !STARTS_ANEW.test(line);

const isBulletNext = (lines: readonly string[]): boolean =>
  BULLET.test(lines.find((line) => line.trim()) ?? '');

// With nothing after the heading: a list that a wrapped line or a blank line has cut short.
const isCutShort = (lines: readonly string[]): boolean => {
  const first = lines.findIndex((line) => line.trim());
  const list = first === -1 ? [] : lines.slice(first);
  const end = list.findIndex((line) => !BULLET.test(line));
  if (end <= 0) return false;
  const after = list.slice(end);
  return isRunOn(after[0] ?? '') || isBulletNext(after);
};

// Whether part of what someone wrote as this line's list is not read. With text on the heading's
// own line, nothing under it is.
const isDropping = ({ value, region }: Entry): boolean => {
  if (!value.trim()) return isCutShort(region());
  const lines = region();
  const isNone = cleanPath(value).toLowerCase() === 'none';
  return isRunOn(lines[0] ?? '') || (!isNone && isBulletNext(lines));
};

export type ScopeLine = {
  // What is written: split at the commas after the heading, or else one per bullet.
  readonly items: readonly string[];
  readonly isInline: boolean;
  readonly isDropping: boolean;
};

// Null when the scope has no such line, which is not the same as an empty one.
export const scopeLine = (text: string | null | undefined, name: string): ScopeLine | null => {
  const found = entries(text, name);
  if (found.length === 0) return null;
  const written = found.flatMap(({ value, bullets }) =>
    value.trim() ? value.split(',') : bullets(),
  );
  return {
    items: written.map((item) => item.trim()).filter(Boolean),
    isInline: found.some(({ value }) => value.trim()),
    isDropping: found.some(isDropping),
  };
};

// Bold, but not where `heading` looks: behind a bullet or a space, or with the colon outside.
const attemptAt = (name: string): string =>
  `^[ \\t]*(?:(?:[-*+>]|#{1,6}|\\d+[.)])[ \\t]+)*\\*\\*[ \\t]*${name}[ \\t]*(?::[ \\t]*\\*\\*|\\*\\*[ \\t]*:)`;

// Someone wrote this line, and none of that name is read.
export const isLineNotRead = (text: string | null | undefined, name: string): boolean => {
  if (entries(text, name).length > 0) return false;
  const attempted = new RegExp(attemptAt(name), 'i');
  return visibleText(text ?? '')
    .split('\n')
    .some((line) => attempted.test(line));
};
