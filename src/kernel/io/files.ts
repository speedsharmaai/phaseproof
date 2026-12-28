import { lstatSync, mkdirSync, readFileSync, statSync, writeFileSync, type Stats } from 'node:fs';
import { dirname } from 'node:path';
import { isRecord, isTooDeep, parseJson } from '../json';
import { attempt, readOrDefault } from '../results';
import { endWithNewline } from '../text';

// Reading a pipe waits for a writer that may never come, and a device may have no end. A command
// can put one where a file was, so only a file is opened.
const refuseSpecial = (file: string, found: Stats): void => {
  if (!found.isFile() && !found.isDirectory()) throw new Error(`${file} is not a file`);
};

// Throws for a file above the limit, before any of it is in memory.
export const readFile = (file: string, maxBytes = Infinity): string => {
  const found = statSync(file);
  refuseSpecial(file, found);
  if (found.size > maxBytes) throw new Error(`${file} is too long`);
  return readFileSync(file, 'utf8');
};

export const readText = (file: string): string | null => readOrDefault(() => readFile(file), null);

export const isOver = (file: string, bytes: number): boolean =>
  readOrDefault(() => statSync(file).size > bytes, false);

// Throws for a file that is too long, or nested too deep to be walked.
export const loadJson = (file: string, maxBytes = Infinity): unknown => {
  const value = parseJson(readFile(file, maxBytes));
  if (isTooDeep(value)) throw new Error('nested too deep');
  return value;
};

// Without a limit: a record of an honest project can list every file it has.
export const readJson = <F>(file: string, fallback: F): unknown =>
  readOrDefault(() => loadJson(file), fallback);

// The settings and approvals are kilobytes. The hook reads them before it answers, it has seconds
// for that, and parsing cannot be interrupted.
const MAX_SETTINGS = 5_000_000;

export const loadSettings = (file: string): unknown => loadJson(file, MAX_SETTINGS);

export const readSettings = <F>(file: string, fallback: F): unknown =>
  readOrDefault(() => loadSettings(file), fallback);

export const writeText = (file: string, text: string): void => {
  mkdirSync(dirname(file), { recursive: true });
  const found = attempt(() => statSync(file));
  if (found.ok) refuseSpecial(file, found.value);
  writeFileSync(file, text);
};

export const jsonText = (data: unknown): string => `${JSON.stringify(data, null, 2)}\n`;

export const writeJson = (file: string, data: unknown): void => writeText(file, jsonText(data));

export const isDirectory = (path: string): boolean =>
  readOrDefault(() => statSync(path).isDirectory(), false);

// A link, a folder or a file that cannot be looked at is left alone.
const canTakeLine = (file: string): boolean => {
  const found = attempt(() => lstatSync(file).isFile());
  if (found.ok) return found.value;
  return isRecord(found.error) && found.error['code'] === 'ENOENT';
};

export const ensureLine = (file: string, line: string): void => {
  if (!canTakeLine(file)) return;
  const text = readText(file) ?? '';
  if (text.split(/\r?\n/).some((existing) => existing.trim() === line)) return;
  writeText(file, `${endWithNewline(text)}${line}\n`);
};
