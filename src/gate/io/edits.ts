import { lstatSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { attempt, isRecord, readOrDefault } from '../../kernel';
import { ensureLine, readJson, toProjectPath, writeJson } from '../../kernel/io';
import { inStateDir, isDoc, ppPath } from '../../phase';
import { isActive, loadConfig } from '../../phase/io';
import { parseEditRecord, type LastEdit } from '../edit-record';

const editFile = (root: string): string => ppPath(root, 'cache', 'last-edit.json');

// A link there, or in place of the folder, could point anywhere.
const canWrite = (file: string): boolean => {
  if (readOrDefault(() => lstatSync(dirname(file)).isSymbolicLink(), false)) return false;
  const found = attempt(() => lstatSync(file).isFile());
  if (found.ok) return found.value;
  return isRecord(found.error) && found.error['code'] === 'ENOENT';
};

const writeEdit = (root: string, file: unknown, now: Date): void => {
  if (!isActive(root)) return;
  const path = toProjectPath(root, String(file ?? ''));
  if (!path || inStateDir(path) || isDoc(path, loadConfig(root).docPaths)) return;
  if (!canWrite(editFile(root))) return;
  ensureLine(ppPath(root, '.gitignore'), 'cache/');
  const mtime = readOrDefault(() => statSync(join(root, path)).mtimeMs, null);
  writeJson(editFile(root), { at: now.toISOString(), mtime, file: path });
};

// The record only makes a later message better, so failing to write it stops nobody.
export const recordEdit = (root: string, file: unknown, now: Date = new Date()): void => {
  attempt(() => writeEdit(root, file, now));
};

export const lastEdit = (root: string): LastEdit => parseEditRecord(readJson(editFile(root), null));
