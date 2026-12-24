// The files of the project that the map looks at. Links are not followed.
import { lstatSync, readdirSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { isRecord } from '../../kernel';
import { isConfig, isDevRequirements, isTestPath, MAX_BYTES, SKIPPED_FOLDERS } from '../names';
import { sourceEcosystem } from '../names';
import type { Ecosystem } from '../table';

export class RootUnreadable extends Error {}

export type File = { readonly rel: string; readonly abs: string; readonly name: string };

export type Walked = {
  readonly files: File[];
  readonly links: string[];
  // Too large to read: configuration, and source that could have imports.
  readonly big: string[];
  readonly bigSources: { readonly rel: string; readonly ecosystem: Ecosystem }[];
  readonly unreadable: string[];
  readonly skipped: Set<string>;
};

const entriesOf = (folder: string): Dirent[] =>
  readdirSync(folder, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );

const takeFile = (walked: Walked, file: File): void => {
  const { rel, abs, name } = file;
  try {
    if (lstatSync(abs).size <= MAX_BYTES) walked.files.push(file);
    else if (isConfig(name) && !isDevRequirements(name)) walked.big.push(rel);
    else {
      const ecosystem = sourceEcosystem(name);
      if (ecosystem && !isTestPath(rel)) walked.bigSources.push({ rel, ecosystem });
    }
  } catch (error) {
    // Gone between the listing and the look at it.
    if (!isRecord(error)) throw error;
  }
};

type Folder = { readonly abs: string; readonly rel: string };

const takeFolder = (walked: Walked, { rel, abs, name }: File): void => {
  if (!SKIPPED_FOLDERS.has(name)) {
    try {
      visit(walked, { abs, rel }, entriesOf(abs));
    } catch (error) {
      if (!isRecord(error)) throw error;
      walked.unreadable.push(rel);
    }
  } else if (name !== '.git' && name !== '.phaseproof') walked.skipped.add(name);
};

// Calls itself once for each folder the disk has inside another.
const visit = (walked: Walked, { abs, rel }: Folder, entries: readonly Dirent[]): void => {
  for (const entry of entries) {
    const { name } = entry;
    const found = { rel: rel ? `${rel}/${name}` : name, abs: join(abs, name), name };
    if (entry.isSymbolicLink()) walked.links.push(found.rel);
    else if (entry.isDirectory()) takeFolder(walked, found);
    else if (entry.isFile()) takeFile(walked, found);
  }
};

const rootEntries = (root: string): Dirent[] => {
  try {
    return entriesOf(root);
  } catch (error) {
    const code = isRecord(error) ? error['code'] : undefined;
    throw new RootUnreadable(typeof code === 'string' ? code : 'unreadable', { cause: error });
  }
};

export const walk = (root: string): Walked => {
  const walked: Walked = {
    files: [],
    links: [],
    big: [],
    bigSources: [],
    unreadable: [],
    skipped: new Set(),
  };
  visit(walked, { abs: root, rel: '' }, rootEntries(root));
  return walked;
};
