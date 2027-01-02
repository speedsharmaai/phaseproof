// The copy in which parts are undone: the files git tracks and those it does not ignore, as they
// are on disk, and an empty temporary folder next to it.
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync } from 'node:fs';
import { realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { trackedFiles, untrackedFiles } from '../../affected/io';
import { attempt } from '../../kernel';

export type Copy = {
  // The top of the repository in the copy, and the temporary folder of the commands.
  readonly folder: string;
  readonly temp: string;
  // Writes a file of the copy, from its top, with a time that no earlier version of it had.
  readonly write: (path: string, text: string) => void;
  readonly remove: () => void;
};

// A link is copied as a link.
const copyOne = (from: string, to: string): void => {
  const found = attempt(() => lstatSync(from));
  if (!found.ok) return;
  mkdirSync(dirname(to), { recursive: true });
  if (found.value.isSymbolicLink()) {
    const isFolder = attempt(() => statSync(from).isDirectory());
    symlinkSync(readlinkSync(from), to, isFolder.ok && isFolder.value ? 'dir' : 'file');
  } else if (found.value.isDirectory()) {
    // A repository inside this one says itself which of its files to bring.
    mkdirSync(to, { recursive: true });
    if (existsSync(join(from, '.git'))) copyFiles(from, to, []);
  } else {
    copyFileSync(from, to);
  }
};

// `skipped` are folders, from the top, whose untracked files are brought in another way.
const copyFiles = (top: string, folder: string, skipped: readonly string[]): void => {
  const untracked = untrackedFiles(top).filter(
    (path) => !skipped.some((each) => path === each || path.startsWith(`${each}/`)),
  );
  for (const path of new Set([...trackedFiles(top), ...untracked])) {
    copyOne(join(top, path), join(folder, path));
  }
};

// Never before now, or a build step would take what it built in an earlier run for up to date.
const writer = (folder: string): Copy['write'] => {
  const times: number[] = [0];
  return (path, text) => {
    const file = join(folder, path);
    writeFileSync(file, text);
    const seconds = Math.max(Math.ceil(Date.now() / 1000), (times.pop() ?? 0) + 1);
    times.push(seconds);
    utimesSync(file, seconds, seconds);
  };
};

export const removeFolder = (folder: string): boolean =>
  attempt(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 })).ok;

export const makeCopy = (top: string, skipped: readonly string[]): Copy => {
  // The real path, as runners resolve it. The names are short: a runner can open a socket in it.
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'pp-')));
  const [folder, temp] = [join(base, 'c'), join(base, 't')];
  const filled = attempt(() => {
    mkdirSync(folder);
    mkdirSync(temp);
    copyFiles(top, folder, skipped);
  });
  if (!filled.ok) {
    removeFolder(base);
    throw filled.error;
  }
  return { folder, temp, write: writer(folder), remove: () => void removeFolder(base) };
};
