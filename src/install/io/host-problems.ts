// Whether the hooks install wrote are still where the tool reads them.
import { join } from 'node:path';
import { entriesOf, field } from '../../kernel';
import { readJson } from '../../kernel/io';
import { ppPath } from '../../phase';
import { installedFiles, readHosts, type InstalledFile } from '../../phase/io';
import { hasGroup, hooksAt } from '../merge';
import { isDamaged } from './host-record-check';

const DAMAGED =
  ' cannot be read, so the installed hosts are not known. The owner restores it from git. ' +
  "If that is not possible, the owner deletes it, takes phaseproof's hook entries (the commands " +
  "with --host <name>) out of each tool's config by hand, and runs phaseproof install <host> again";

const entryProblems = (root: string, name: string, file: InstalledFile): string[] => {
  const config = readJson(join(root, file.path), null);
  const redo = `The owner runs phaseproof uninstall ${name}, then install ${name}`;
  if (!config) {
    return [
      `${file.path} is missing or cannot be read, so the ${name} hook is not in place. ${redo}`,
    ];
  }
  return entriesOf(file['groups'] ?? {})
    .filter(
      ([event, group]) => !hasGroup(field(hooksAt(config, file['at'] ?? ['hooks']), event), group),
    )
    .map(
      ([event]) =>
        `${file.path}: phaseproof's ${event} entry was removed or changed, so the ${name} hook is not in place. ${redo}`,
    );
};

export const hostProblems = (root: string): string[] => {
  const { hosts, damaged } = readHosts(root);
  const known = ppPath(root, 'approvals', 'hosts.json').slice(root.length + 1);
  const isWhole = !Object.values(hosts).some(isDamaged);
  const records = Object.entries(isWhole ? hosts : {}).flatMap(([name, record]) =>
    installedFiles(record)
      .filter((file) => file['kind'] === 'hooks')
      .flatMap((file) => entryProblems(root, name, file)),
  );
  return damaged || !isWhole ? [`${known}${DAMAGED}`] : records;
};
