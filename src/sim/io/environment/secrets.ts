// Every value that must not appear in what a run or a report keeps.
import { lstatSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, isRecord, MAX_SECRETS, MIN_LENGTH } from '../../../kernel';
import { readEnv } from '../../environment/env-read';
import { headerValues, hideable } from '../../environment/secret-values';
import { propertyOf } from '../../scenarios/property';
import { envFiles } from './env-files';

const MAX_ENV_BYTES = 256 * 1024;

export type Unclear = { readonly file: string; readonly names: readonly string[] };

export type Secrets = {
  readonly secrets: readonly string[];
  readonly dropped: number;
  readonly skipped: readonly string[];
  readonly unsearched: number;
  readonly short: number;
  readonly unread: readonly string[];
  readonly crowded: readonly string[];
  readonly unclear: readonly Unclear[];
};

export type SecretSources = {
  readonly manifest?: unknown;
  readonly scenarios?: unknown;
};

type FileRead = { readonly text: string } | { readonly isUnread: boolean };

// A file that went away between the listing and the look is not one that could not be read.
const isStillThere = (file: string, error: unknown): boolean => {
  const looked = attempt(() => lstatSync(file).isFile());
  if (!looked.ok) return true;
  return looked.value || !isRecord(error) || error['code'] !== 'ENOENT';
};

const textOf = (file: string): FileRead => {
  try {
    if (!statSync(file).isFile() || statSync(file).size > MAX_ENV_BYTES) {
      throw new Error('too large');
    }
    return { text: readFileSync(file, 'utf8') };
  } catch (error) {
    return { isUnread: isStillThere(file, error) };
  }
};

type Gathered = {
  readonly services: readonly string[];
  readonly found: string[];
  readonly unread: string[];
  readonly crowded: Set<string>;
  readonly unclear: Unclear[];
};

const add = ({ found }: Gathered, value: unknown): void => {
  for (const one of hideable(value)) found.push(one);
};

const fromFile = (into: Gathered, root: string, rel: string): void => {
  const read = textOf(join(root, rel));
  if (!('text' in read)) {
    if (read.isUnread) into.unread.push(rel);
    return;
  }
  const names = new Set<string>();
  const values = readEnv(read.text, {
    shell: rel.split('/').pop() === '.envrc',
    services: into.services,
    crowded: () => into.crowded.add(rel),
    unread: (name) => names.add(name),
  });
  if (names.size) into.unclear.push({ file: rel, names: [...names] });
  for (const value of values) add(into, value);
};

type Listing = { readonly redact?: unknown };

const isListing = (value: unknown): value is Listing => typeof value === 'object' && value !== null;

const listedIn = (manifest: unknown): readonly unknown[] => {
  const list = (isListing(manifest) ? manifest.redact : undefined) ?? [];
  if (!Array.isArray(list)) throw new TypeError('"redact" in sim.json is not a list');
  return list;
};

const isShort = (value: unknown): boolean => {
  if (value === null) throw new TypeError('"redact" in sim.json holds null');
  const length = typeof value === 'string' ? value.length : propertyOf(value, 'length');
  return Number(length) < MIN_LENGTH;
};

const gathering = (manifest: unknown): Gathered => ({
  services: Object.keys(Object(propertyOf(manifest, 'services') ?? {})),
  found: [],
  unread: [],
  crowded: new Set(),
  unclear: [],
});

// "redact" in sim.json first, so a limit never drops one, then env files and secret headers.
export const collectSecrets = (
  root: string,
  { manifest = {}, scenarios = [] }: SecretSources = {},
): Secrets => {
  const into = gathering(manifest);
  const listed = listedIn(manifest);
  for (const value of listed) add(into, value);
  const env = envFiles(root);
  for (const rel of env.unreadable) into.unread.push(rel);
  for (const rel of env.files) fromFile(into, root, rel);
  for (const value of headerValues({ scenarios })) add(into, value);
  const all = [...new Set(into.found)];
  return {
    secrets: all.slice(0, MAX_SECRETS),
    dropped: Math.max(0, all.length - MAX_SECRETS),
    skipped: env.skipped,
    unsearched: env.unsearched,
    short: listed.filter(isShort).length,
    unread: into.unread,
    crowded: [...into.crowded],
    unclear: into.unclear,
  };
};
