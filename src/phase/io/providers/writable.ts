// Whether the records can be written, asked before anything is sent.
import { accessSync, constants, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { attempt, isRecord } from '../../../kernel';
import { countsFile } from './counts';
import { allowFile, ledgerFile, lockFile } from './files';

const REASONS: Readonly<Record<string, string>> = {
  EACCES: 'is read-only for this user',
  EPERM: 'is read-only for this user',
  EROFS: 'is on a read-only disk',
  EISDIR: 'is a folder where a file should be',
  ENOTDIR: 'has a file where a folder should be',
};

const codeOf = (error: unknown): unknown => (isRecord(error) ? error['code'] : undefined);

export const reasonOf = (error: unknown): string => {
  const code = codeOf(error);
  const message = isRecord(error) ? error['message'] : undefined;
  return REASONS[String(code)] ?? `cannot be used (${code ?? message})`;
};

// Why a file that is not there yet could not be made, or null.
const creatable = (folder: string): string | null => {
  const found = attempt(() => {
    if (!statSync(folder).isDirectory()) return 'cannot be created: a file is in the way';
    accessSync(folder, constants.W_OK | constants.X_OK);
    return null;
  });
  if (found.ok) return found.value;
  const isLast = codeOf(found.error) !== 'ENOENT' || dirname(folder) === folder;
  return isLast ? reasonOf(found.error) : creatable(dirname(folder));
};

const unwritable = (file: string): string | null => {
  const found = attempt(() => {
    if (statSync(file).isDirectory()) return 'is a folder where a file should be';
    accessSync(file, constants.W_OK);
    return null;
  });
  if (found.ok) return found.value;
  return codeOf(found.error) === 'ENOENT' ? creatable(dirname(file)) : reasonOf(found.error);
};

export const assertWritable = (root: string, extra: readonly (string | null)[] = []): void => {
  const files = [ledgerFile(root), allowFile(root), countsFile(root), lockFile(root), ...extra];
  for (const file of files) {
    if (!file) continue;
    const why = unwritable(file);
    if (why) throw new Error(`${file} ${why}, so nothing was sent. Fix that path, then try again`);
  }
};
