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

// What has been written so far, which a failure halfway has to take back.
type Journal = {
  readonly written: { readonly path: string; readonly before: string | null }[];
  readonly dirs: string[];
  readonly files: object[];
};

type Writing = { readonly journal: Journal; readonly wanted: Wanted };

const writeOne = (root: string, file: Planned, { journal, wanted }: Writing): void => {
  const absolute = join(root, file.path);
  const before = readText(absolute);
  const { text, entry } = contentOf(file, before, wanted);
  for (const folder of missingDirs(root, file.path)) {
    mkdirSync(join(root, folder));
    journal.dirs.push(folder);
  }
  writeFileSync(absolute, text);
  journal.written.push({ path: file.path, before });
  journal.files.push({ path: file.path, ...entry, after: sha256(text) });
};

const undo = (root: string, { written, dirs }: Journal): void => {
  for (const { path, before } of [...written].reverse()) {
    if (before === null) rmSync(join(root, path), { force: true });
    else writeFileSync(join(root, path), before);
  }
  // A folder that holds something else by now stays.
  for (const folder of [...dirs].reverse()) attempt(() => rmdirSync(join(root, folder)));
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
  const journal: Journal = { written: [], dirs: [], files: [] };
  try {
    for (const file of files) writeOne(root, file, { journal, wanted });
    const record = { installedAt, plugin: PLUGIN_ROOT, files: journal.files, dirs: journal.dirs };
    writeJson(hostsFile(root), { hosts: { ...hosts, [host]: record } });
  } catch (error) {
    undo(root, journal);
    const why = field(error, 'message');
    throw new Error(`${why}. Everything written so far was put back`, { cause: error });
  }
};
