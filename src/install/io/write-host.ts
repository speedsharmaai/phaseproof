// Writes what was planned and records it, or puts back everything it wrote.
import { mkdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { attempt, canonicalJson, field, sha256 } from '../../kernel';
import { jsonText, readText } from '../../kernel/io';
import { HOST_PLACES } from '../../phase';
import { hostsFile, PLUGIN_ROOT } from '../../phase/io';
import { agentsSection } from '../codex-skill';
import {
  codexGroups,
  installGroups,
  type Groups,
  type HostName,
  type HostSpec,
} from '../host-config';
import { addedKeys, mergeHooks } from '../merge';
import { missingDirs } from './paths';
import type { Planned } from './plan';

type Write = (file: string, text: string) => void;

type Wanted = { readonly groups: Groups; readonly spec: HostSpec };
type Content = { readonly text: string; readonly entry: object };

const hooksContent = (before: string | null, file: string, { groups, spec }: Wanted): Content => ({
  text: mergeHooks(before, { groups, file, spec }),
  entry: {
    kind: 'hooks',
    existed: before !== null,
    before,
    added: addedKeys(before, spec),
    groups,
    at: spec.at,
    part: sha256(`${canonicalJson(groups)}`),
  },
});

const sectionContent = (before: string | null): Content => {
  const section = agentsSection();
  const isEmpty = before === null || before === '';
  const prefix = isEmpty ? '' : `${before.endsWith('\n') ? '' : '\n'}\n`;
  return {
    text: `${before ?? ''}${prefix}${section}\n`,
    entry: { kind: 'section', existed: before !== null, prefix, section, part: sha256(section) },
  };
};

const contentOf = (file: Planned, before: string | null, wanted: Wanted): Content => {
  if (file.kind === 'hooks') return hooksContent(before, file.path, wanted);
  if (file.kind === 'skill') return { text: file.text, entry: { kind: 'skill', existed: false } };
  return sectionContent(before);
};

const inProject = (root: string, file: string): string => relative(root, file).split(sep).join('/');

// What has been written so far, which a failure halfway has to take back. It is the one place that
// changes while an install runs.
const createJournal = (root: string, write: Write) => {
  const written: { readonly file: string; readonly before: string | null }[] = [];
  const dirs: string[] = [];
  const files: object[] = [];
  return {
    madeDir: (folder: string): void => {
      dirs.push(folder);
    },
    // Noted before the write: one that fails can already have emptied the file.
    write: (file: string, before: string | null, text: string): void => {
      written.push({ file, before });
      write(file, text);
    },
    wrote: (entry: object): void => {
      files.push(entry);
    },
    record: (): { readonly files: readonly object[]; readonly dirs: readonly string[] } => ({
      files,
      dirs,
    }),
    // Gives the files that could not be put back. Each is tried, whatever became of the others.
    undo: (): readonly string[] => {
      const lost = [...written].reverse().filter(({ file, before }) => {
        // The write that failed may not have touched the file, or be allowed to.
        if (readText(file) === before) return false;
        if (before === null) return !attempt(() => rmSync(file, { force: true })).ok;
        return !attempt(() => write(file, before)).ok;
      });
      // A folder that holds something else by now stays.
      for (const folder of [...dirs].reverse()) attempt(() => rmdirSync(join(root, folder)));
      return lost.map(({ file }) => inProject(root, file));
    },
  };
};

type Journal = ReturnType<typeof createJournal>;

type Writing = { readonly journal: Journal; readonly wanted: Wanted };

const makeFolders = (root: string, path: string, journal: Journal): void => {
  for (const folder of missingDirs(root, path)) {
    mkdirSync(join(root, folder));
    journal.madeDir(folder);
  }
};

const writeOne = (root: string, file: Planned, { journal, wanted }: Writing): void => {
  const absolute = join(root, file.path);
  const before = readText(absolute);
  const { text, entry } = contentOf(file, before, wanted);
  makeFolders(root, file.path, journal);
  journal.write(absolute, before, text);
  journal.wrote({ path: file.path, ...entry, after: sha256(text) });
};

export type Install = {
  readonly host: HostName;
  readonly files: readonly Planned[];
  readonly hosts: Readonly<Record<string, unknown>>;
};

const undone = (lost: readonly string[]): string =>
  lost.length
    ? `These files could not be put back: ${lost.join(', ')}`
    : 'Everything written so far was put back';

export const writeHost = (
  root: string,
  { host, files, hosts }: Install,
  write: Write = writeFileSync,
): void => {
  const groups = host === 'codex' ? codexGroups(PLUGIN_ROOT) : installGroups(host, PLUGIN_ROOT);
  const wanted: Wanted = { groups, spec: HOST_PLACES[host] };
  const installedAt = new Date().toISOString();
  const journal = createJournal(root, write);
  try {
    for (const file of files) writeOne(root, file, { journal, wanted });
    const record = { installedAt, plugin: PLUGIN_ROOT, ...journal.record() };
    const recordFile = hostsFile(root);
    const text = jsonText({ hosts: { ...hosts, [host]: record } });
    // After the text: the record names only the folders of the tool's own files.
    makeFolders(root, inProject(root, recordFile), journal);
    journal.write(recordFile, readText(recordFile), text);
  } catch (error) {
    const lost = journal.undo();
    throw new Error(`${field(error, 'message')}. ${undone(lost)}`, { cause: error });
  }
};
