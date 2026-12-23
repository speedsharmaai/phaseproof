// The `**Name:**` lines of a phase's scope.md.
import { visibleText } from '../kernel';

const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;

const heading = (name: string): string => `^\\*\\*${name}:\\*\\*[ \\t]*(.*)$`;

// The bulleted list under a heading line, after any blank lines.
const bulletsFrom = (lines: readonly string[], first: number): readonly string[] => {
  const items: string[] = [];
  for (const offset of Array(lines.length - first).keys()) {
    const line = lines[first + offset] ?? '';
    if (items.length === 0 && !line.trim()) continue;
    if (!BULLET.test(line)) break;
    items.push(line.replace(BULLET, ''));
  }
  return items;
};

type Entry = { readonly value: string; readonly bullets: () => readonly string[] };

// Every line with this heading, with what follows it on the line and under it.
const entries = (text: string | null | undefined, name: string): readonly Entry[] => {
  const lines = visibleText(text ?? '').split('\n');
  const head = new RegExp(heading(name));
  return lines.flatMap((line, at) => {
    const match = head.exec(line);
    return match ? [{ value: match[1] ?? '', bullets: () => bulletsFrom(lines, at + 1) }] : [];
  });
};

const cleanPath = (value: string): string =>
  value
    .trim()
    .replace(/^`|`$/g, '')
    .replace(/\s+\(.*\)$/, '')
    .replace(/^`|`$/g, '')
    .replace(/^\.\//, '')
    .trim();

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
