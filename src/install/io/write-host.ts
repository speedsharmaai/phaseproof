// Writes what was planned and records it, or puts back everything it wrote.
import { mkdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, canonicalJson, field, sha256 } from '../../kernel';
import { readText, writeJson } from '../../kernel/io';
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

// What has been written so far, which a failure halfway has to take back. It is the one place that
// changes while an install runs.
const createJournal = (root: string) => {
  const written: { readonly path: string; readonly before: string | null }[] = [];
  const dirs: string[] = [];
  const files: object[] = [];
  return {
    madeDir: (folder: string): void => {
      dirs.push(folder);
    },
    wrote: (path: string, before: string | null, entry: object): void => {
      written.push({ path, before });
      files.push({ path, ...entry });
    },
    record: (): { readonly files: readonly object[]; readonly dirs: readonly string[] } => ({
      files,
      dirs,
    }),
    undo: (): void => {
      for (const { path, before } of [...written].reverse()) {
        // The write that failed may not have touched the file, or be allowed to.
        if (readText(join(root, path)) === before) continue;
        if (before === null) rmSync(join(root, path), { force: true });
        else writeFileSync(join(root, path), before);
      }
      // A folder that holds something else by now stays.
      for (const folder of [...dirs].reverse()) attempt(() => rmdirSync(join(root, folder)));
    },
  };
};

type Writing = { readonly journal: ReturnType<typeof createJournal>; readonly wanted: Wanted };

const writeOne = (root: string, file: Planned, { journal, wanted }: Writing): void => {
  const absolute = join(root, file.path);
  const before = readText(absolute);
  const { text, entry } = contentOf(file, before, wanted);
  for (const folder of missingDirs(root, file.path)) {
    mkdirSync(join(root, folder));
    journal.madeDir(folder);
  }
  // Noted first: a write that fails can already have emptied the file.
  journal.wrote(file.path, before, { ...entry, after: sha256(text) });
  writeFileSync(absolute, text);
};

export type Install = {
  readonly host: HostName;
  readonly files: readonly Planned[];
  readonly hosts: Readonly<Record<string, unknown>>;
};

export const writeHost = (root: string, { host, files, hosts }: Install): void => {
  const groups = host === 'codex' ? codexGroups(PLUGIN_ROOT) : installGroups(host, PLUGIN_ROOT);
  const wanted: Wanted = { groups, spec: HOST_PLACES[host] };
  const installedAt = new Date().toISOString();
  const journal = createJournal(root);
  try {
    for (const file of files) writeOne(root, file, { journal, wanted });
    const record = { installedAt, plugin: PLUGIN_ROOT, ...journal.record() };
    writeJson(hostsFile(root), { hosts: { ...hosts, [host]: record } });
  } catch (error) {
    journal.undo();
    const why = field(error, 'message');
    throw new Error(`${why}. Everything written so far was put back`, { cause: error });
  }
};
