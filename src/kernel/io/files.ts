import { lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isRecord, isTooDeep, parseJson } from '../json';
import { attempt, readOrDefault } from '../results';
import { endWithNewline } from '../text';

export const readText = (file: string): string | null =>
  readOrDefault(() => readFileSync(file, 'utf8'), null);

// The records and settings are kilobytes. A hook has seconds to answer, and parsing takes them.
const MAX_JSON_LENGTH = 10_000_000;

// Throws for a file that is too long, or nested too deep to be walked.
export const loadJson = (file: string): unknown => {
  const text = readFileSync(file, 'utf8');
  if (text.length > MAX_JSON_LENGTH) throw new Error('too long');
  const value = parseJson(text);
  if (isTooDeep(value)) throw new Error('nested too deep');
  return value;
};

export const readJson = <F>(file: string, fallback: F): unknown =>
  readOrDefault(() => loadJson(file), fallback);

export const writeText = (file: string, text: string): void => {
  mkdirSync(dirname(file), { recursive: true });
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
