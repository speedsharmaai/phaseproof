import { lstatSync, readdirSync, readFileSync, readlinkSync, type Stats } from 'node:fs';
import { join } from 'node:path';
import { readOrDefault, sha256, toLf } from '../../kernel';
import { SIM_DIR } from '../names';
import { signedSimOf } from '../parsers';
import { loadApproval } from './records';

const MAX_FILES = 1000;
const MAX_BYTES = 16 * 1024 * 1024;
const FOLDER = null;

const contentDigest = (file: string, found: Stats): string => {
  const bytes = readFileSync(file);
  const content = bytes.includes(0) ? bytes : toLf(bytes.toString('utf8'));
  return `${found.nlink > 1 ? 'hardlink:' : ''}${sha256(content)}`;
};

const entryDigest = (file: string): string | typeof FOLDER => {
  const found = lstatSync(file);
  if (found.isSymbolicLink()) return `link:${sha256(readlinkSync(file))}`;
  if (found.isDirectory()) return FOLDER;
  if (!found.isFile()) return 'not-a-file';
  return found.size > MAX_BYTES ? `too-large:${found.size}` : contentDigest(file, found);
};

type Walk = {
  readonly root: string;
  readonly digests: Map<string, string>;
  // Every entry looked at, folders too, which is what the limit counts.
  readonly seen: string[];
};

const walk = (state: Walk, folder: string): void => {
  const names = readOrDefault(() => readdirSync(join(state.root, folder)).sort(), []);
  for (const name of names) {
    const path = `${folder}/${name}`;
    state.seen.push(path);
    if (state.seen.length > MAX_FILES) {
      state.digests.set(`${SIM_DIR}/...`, 'too-many');
      return;
    }
    const digest = readOrDefault(() => entryDigest(join(state.root, path)), 'unreadable');
    if (digest === FOLDER) walk(state, path);
    else state.digests.set(path, digest);
  }
};

// Every entry under sim/ by the name the file system gives it, so a rename in case only, a link or
// a hard link changes the map.
export const simDigests = (root: string): Record<string, string> => {
  const state: Walk = { root, digests: new Map(), seen: [] };
  const isLink = readOrDefault(() => lstatSync(join(root, SIM_DIR)).isSymbolicLink(), null);
  if (isLink) state.digests.set(SIM_DIR, 'link');
  if (isLink === false) walk(state, SIM_DIR);
  return Object.fromEntries(state.digests);
};

export const changedSim = (root: string, phase: string): string[] => {
  const signed = signedSimOf(loadApproval(root, phase));
  if (!signed) return [];
  const now = simDigests(root);
  return [...new Set([...Object.keys(signed), ...Object.keys(now)])]
    .filter((path) => signed[path] !== now[path])
    .sort();
};
