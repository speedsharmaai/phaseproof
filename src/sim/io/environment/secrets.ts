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

type FromFile = {
  readonly rel: string;
  readonly values: readonly string[];
  readonly isUnread: boolean;
  readonly isCrowded: boolean;
  // The assignments a shell would not take as written.
  readonly names: readonly string[];
};

const fromFile = (root: string, rel: string, services: readonly string[]): FromFile => {
  const read = textOf(join(root, rel));
  const nothing = { rel, values: [], isUnread: false, isCrowded: false, names: [] };
  if (!('text' in read)) return { ...nothing, isUnread: read.isUnread };
  const names = new Set<string>();
  const crowded = new Set<string>();
  const values = readEnv(read.text, {
    shell: rel.split('/').pop() === '.envrc',
    services,
    crowded: () => crowded.add(rel),
    unread: (name) => names.add(name),
  });
  return { ...nothing, values, isCrowded: crowded.size > 0, names: [...names] };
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

const servicesOf = (manifest: unknown): readonly string[] =>
  Object.keys(Object(propertyOf(manifest, 'services') ?? {}));

// "redact" in sim.json first, so a limit never drops one, then env files and secret headers.
export const collectSecrets = (
  root: string,
  { manifest = {}, scenarios = [] }: SecretSources = {},
): Secrets => {
  const services = servicesOf(manifest);
  const listed = listedIn(manifest);
  const env = envFiles(root);
  const read = env.files.map((rel) => fromFile(root, rel, services));
  const values = [
    ...listed,
    ...read.flatMap((file) => file.values),
    ...headerValues({ scenarios }),
  ];
  const all = [...new Set(values.flatMap(hideable))];
  return {
    secrets: all.slice(0, MAX_SECRETS),
    dropped: Math.max(0, all.length - MAX_SECRETS),
    skipped: env.skipped,
    unsearched: env.unsearched,
    short: listed.filter(isShort).length,
    unread: [...env.unreadable, ...read.filter((file) => file.isUnread).map((file) => file.rel)],
    crowded: read.filter((file) => file.isCrowded).map((file) => file.rel),
    unclear: read
      .filter((file) => file.names.length > 0)
      .map(({ rel, names }) => ({ file: rel, names })),
  };
};
