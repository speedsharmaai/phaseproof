// Which other tools phaseproof was installed for, and the files the install wrote.
import { existsSync } from 'node:fs';
import { isRecord } from '../../kernel';
import { readSettings, readText } from '../../kernel/io';
import { ppPath } from '../files';

export type HostRecord = {
  readonly hosts: Readonly<Record<string, unknown>>;
  readonly damaged: boolean;
};

export type InstalledFile = Readonly<Record<string, unknown>> & { readonly path: string };

export const hostsFile = (root: string): string => ppPath(root, 'approvals', 'hosts.json');

export const readHosts = (root: string): HostRecord => {
  if (readText(hostsFile(root)) === null) {
    return { hosts: {}, damaged: existsSync(hostsFile(root)) };
  }
  const raw = readSettings(hostsFile(root), null);
  const hosts = isRecord(raw) ? raw['hosts'] : null;
  return isRecord(hosts) ? { hosts, damaged: false } : { hosts: {}, damaged: true };
};

export const installedHosts = (root: string): string[] => Object.keys(readHosts(root).hosts);

// Whether a tool other than Claude Code works here, or may.
export const hostsOther = (root: string): boolean => {
  const { hosts, damaged } = readHosts(root);
  return damaged || Object.keys(hosts).length > 0;
};

const isInstalledFile = (file: unknown): file is InstalledFile =>
  isRecord(file) && typeof file['path'] === 'string';

export const installedFiles = (record: unknown): InstalledFile[] => {
  const files = isRecord(record) ? record['files'] : null;
  return Array.isArray(files) ? files.filter(isInstalledFile) : [];
};

export const hookConfigFiles = (root: string): string[] =>
  Object.values(readHosts(root).hosts).flatMap((host) =>
    installedFiles(host)
      .filter((file) => file['kind'] === 'hooks')
      .map((file) => file.path),
  );
