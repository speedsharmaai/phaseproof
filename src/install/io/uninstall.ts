// Takes out what install wrote. What the user changed since is kept, and said.
import { rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, field, isRecord, sha256, textValue } from '../../kernel';
import { readJson, readText, writeJson } from '../../kernel/io';
import { hostsFile, installedFiles, readHosts, type InstalledFile } from '../../phase/io';
import type { HostName } from '../host-config';
import { isSameAsBefore, pathTo, removeGroups } from '../merge';
import { isDamaged } from './host-record-check';

type Found = { readonly absolute: string; readonly now: string; readonly isUnchanged: boolean };

// The record holds the old text. Anything else there is refused before the file is touched.
const putBack = (path: string, before: unknown): void => {
  writeFileSync(path, textValue(before));
};

const includes = (added: unknown, key: string): boolean => {
  if (typeof added === 'string') return added.includes(key);
  if (Array.isArray(added)) return added.includes(key);
  throw new TypeError('(f.added ?? []).includes is not a function');
};

const removeSkill = (file: InstalledFile, { absolute, isUnchanged }: Found): string | null => {
  if (!isUnchanged) return `${file.path} was edited, so it was left in place`;
  rmSync(absolute);
  return null;
};

const restore = (file: InstalledFile, absolute: string): null => {
  if (file['existed']) putBack(absolute, file['before']);
  else rmSync(absolute);
  return null;
};

// The config without phaseproof's groups, and without the keys install had to add once nothing
// else is left.
const withoutOurs = (file: InstalledFile, config: Readonly<Record<string, unknown>>) => {
  const at = pathTo(file['at'] === undefined ? ['hooks'] : file['at']);
  const next = removeGroups(config, { groups: file['groups'], at });
  const bare = Object.fromEntries(
    Object.entries(next).filter(([key]) => !includes(file['added'] ?? [], key)),
  );
  return Object.keys(bare).length ? next : bare;
};

const writeRest = (file: InstalledFile, absolute: string, next: Record<string, unknown>) => {
  const existed = file['existed'];
  if (!existed && !Object.keys(next).length) return rmSync(absolute);
  if (existed && isSameAsBefore(file['before'], next, file['at'] ?? ['hooks'])) {
    return putBack(absolute, file['before']);
  }
  return writeFileSync(absolute, `${JSON.stringify(next, null, 2)}\n`);
};

const removeHooks = (file: InstalledFile, { absolute, isUnchanged }: Found): string | null => {
  if (isUnchanged) return restore(file, absolute);
  const config = readJson(absolute, null);
  if (!isRecord(config)) {
    return `${file.path} cannot be read as JSON, so phaseproof's entries were left in place`;
  }
  writeRest(file, absolute, withoutOurs(file, config));
  return `${file.path} was edited since install; phaseproof's entries were taken out and the rest was kept`;
};

const removeSection = (file: InstalledFile, { absolute, now, isUnchanged }: Found) => {
  const whole = `${file['prefix']}${file['section']}\n`;
  const at = now.lastIndexOf(whole);
  if (at === -1) {
    return `${file.path}: phaseproof's section was edited or removed, so nothing was changed there`;
  }
  const rest = now.slice(0, at) + now.slice(at + whole.length);
  if (!file['existed'] && !rest.trim()) rmSync(absolute);
  else writeFileSync(absolute, rest);
  if (isUnchanged) return null;
  return `${file.path} was edited since install; phaseproof's section was taken out and the rest was kept`;
};

const removeOne = (root: string, file: InstalledFile): string | null => {
  const absolute = join(root, file.path);
  const now = readText(absolute);
  if (now === null) return `${file.path} was already gone`;
  const found = { absolute, now, isUnchanged: sha256(now) === file['after'] };
  if (file['kind'] === 'skill') return removeSkill(file, found);
  if (file['kind'] === 'hooks') return removeHooks(file, found);
  return removeSection(file, found);
};

const removeDirs = (root: string, record: unknown): void => {
  const dirs = field(record, 'dirs');
  // A folder that is not empty, or an entry that is not a path, stays.
  for (const folder of Array.isArray(dirs) ? [...dirs].reverse() : []) {
    attempt(() => rmdirSync(join(root, textValue(folder))));
  }
};

const forget = (root: string, host: string, hosts: Readonly<Record<string, unknown>>): void => {
  const rest = Object.fromEntries(Object.entries(hosts).filter(([name]) => name !== host));
  if (Object.keys(rest).length) writeJson(hostsFile(root), { hosts: rest });
  else rmSync(hostsFile(root), { force: true });
};

export const uninstallHost = (root: string, host: HostName, out: (text: string) => void): void => {
  const { hosts, damaged } = readHosts(root);
  // Before anything is taken out, so that it is not left half done.
  if (damaged || isDamaged(hosts[host])) {
    throw new Error(
      '.phaseproof/approvals/hosts.json cannot be read, so the files install wrote are not ' +
        'known. Restore it from git',
    );
  }
  const record = hosts[host];
  if (!record) throw new Error(`${host} is not installed in this project`);
  const notes = installedFiles(record).flatMap((file) => removeOne(root, file) || []);
  removeDirs(root, record);
  forget(root, host, hosts);
  out(`${host} uninstalled.${notes.length ? `\n${notes.join('\n')}` : ''}`);
};
