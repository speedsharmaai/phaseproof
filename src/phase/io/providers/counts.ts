// Round counts kept inside .git, which a checkout or a reset of the project does not undo.
import { join, resolve } from 'node:path';
import { attempt, isRecord } from '../../../kernel';
import { readGit, readJson, writeJson } from '../../../kernel/io';
import { providerAsked, type ReviewKey } from '../../providers/ledger';

type Counts = Readonly<Record<string, unknown>>;

export type Asked = { readonly fingerprint: string; readonly settings: string };

export const countsFile = (root: string): string | null => {
  const folder = readGit(root, ['rev-parse', '--git-common-dir']);
  return folder ? join(resolve(root, folder), 'phaseproof', 'outside-rounds.json') : null;
};

const countKey = ({ phase, kind, provider }: ReviewKey): string => `${phase}|${kind}|${provider}`;

const askedKey = (key: ReviewKey, { fingerprint, settings }: Asked): string =>
  `${countKey(key)}|${fingerprint}|${settings}`;

const readCounts = (root: string): { readonly file: string | null; readonly counts: Counts } => {
  const file = countsFile(root);
  const raw = file ? readJson(file, {}) : {};
  return { file, counts: isRecord(raw) ? raw : {} };
};

const askedIn = (counts: Counts): Counts => (isRecord(counts['asked']) ? counts['asked'] : {});

export const gitCount = (root: string, key: ReviewKey): number =>
  Number(readCounts(root).counts[countKey(key)]) || 0;

export const gitAsked = (root: string, key: ReviewKey, asked: Asked): boolean =>
  Boolean(askedIn(readCounts(root).counts)[askedKey(key, asked)]);

export const bumpCount = (root: string, key: ReviewKey, asked: Asked | null = null): boolean => {
  const { file, counts } = readCounts(root);
  if (!file) return true;
  return attempt(() => {
    const count = (Number(counts[countKey(key)]) || 0) + 1;
    const next = { ...counts, [countKey(key)]: count };
    const known = asked && { asked: { ...askedIn(counts), [askedKey(key, asked)]: true } };
    writeJson(file, { ...next, ...known });
  }).ok;
};

export const resetCounts = (root: string, { phase, provider }: Omit<ReviewKey, 'kind'>): void => {
  const { file, counts } = readCounts(root);
  if (!file) return;
  const isKept = (key: string): boolean => {
    if (!key.startsWith(`${phase}|`)) return true;
    const asker = providerAsked(key.split('|')[2] ?? '');
    return !(key.endsWith(`|${provider}`) || asker === provider);
  };
  const kept = (from: Counts): Counts =>
    Object.fromEntries(Object.entries(from).filter(([key]) => isKept(key)));
  const rounds = Object.entries(kept(counts)).filter(([key]) => key !== 'asked');
  writeJson(file, { ...Object.fromEntries(rounds), asked: kept(askedIn(counts)) });
};
