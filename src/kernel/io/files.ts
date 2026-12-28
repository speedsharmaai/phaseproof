import { lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isRecord, isTooDeep, parseJson } from '../json';
import { attempt, readOrDefault } from '../results';
import { endWithNewline } from '../text';

export const readText = (file: string): string | null =>
  readOrDefault(() => readFileSync(file, 'utf8'), null);

// A file nested too deep to be walked counts as one that cannot be read.
export const readJson = <F>(file: string, fallback: F): unknown => {
  const found = attempt(() => parseJson(readFileSync(file, 'utf8')));
  return found.ok && !isTooDeep(found.value) ? found.value : fallback;
};

export const writeText = (file: string, text: string): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

export const writeJson = (file: string, data: unknown): void =>
  writeText(file, `${JSON.stringify(data, null, 2)}\n`);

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
