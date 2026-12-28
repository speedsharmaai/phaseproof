// Whether each locked test of a phase can be held as written.
import { lstatSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { readOrDefault } from '../../kernel';
import { exactCase, linkedPath, toProjectPath } from '../../kernel/io';
import { isTooLongToLock, lockedTests } from '../../phase/io';
import { isTestFile } from '../test-files';

export const isRegularFile = (path: string): boolean =>
  readOrDefault(() => lstatSync(path).isFile(), false);

type Fault = readonly [(root: string, path: string) => boolean, string];

const FILE_FAULTS: readonly Fault[] = [
  [linkedPath, 'is or sits under a symlink. Lock the real file.'],
  [
    (root, path) => !isRegularFile(join(root, path)),
    'does not exist yet, or is not a file. Write it before approval, or take it off **Locked tests:**.',
  ],
  [
    (root, path) => !exactCase(root, path),
    'differs in upper and lower case from the file on disk. Use the exact name.',
  ],
  [(_root, path) => !isTestFile(path), 'does not look like a test file. Only tests can be locked.'],
  [
    isTooLongToLock,
    'is over 16 MB, too long to be compared. Split it, or take it off **Locked tests:**.',
  ],
];

export const lockIssue = (root: string, written: string): string | null => {
  if (isAbsolute(written) || written.includes('\\')) {
    return `locked test ${written}: write it as a path relative to the project folder, with forward slashes.`;
  }
  const path = toProjectPath(root, written);
  if (!path || path === '.phaseproof' || path.startsWith('.phaseproof/')) {
    return `locked test ${written} is outside the project. List paths relative to the project folder.`;
  }
  const fault = FILE_FAULTS.find(([isFaulty]) => isFaulty(root, path));
  return fault ? `locked test ${written} ${fault[1]}` : null;
};

export const lockIssues = (root: string, phase: string): string[] =>
  lockedTests(root, phase).flatMap((path) => lockIssue(root, path) ?? []);
