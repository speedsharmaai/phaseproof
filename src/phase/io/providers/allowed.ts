import { isRecord } from '../../../kernel';
import { readSettings, writeJson } from '../../../kernel/io';
import { settingsHash } from '../../providers/describe';
import type { Settings } from '../../providers/settings';
import { allowFile } from './files';

type Records = Readonly<Record<string, unknown>>;

export type Allowed = { readonly providers: Records; readonly [key: string]: unknown };

const isAllowed = (raw: unknown): raw is Allowed => isRecord(raw) && isRecord(raw['providers']);

export const readAllowed = (root: string): Allowed => {
  const raw = readSettings(allowFile(root), null);
  return isAllowed(raw) ? raw : { providers: {} };
};

export const writeAllowed = (root: string, record: Allowed): void =>
  writeJson(allowFile(root), record);

export const allowState = (
  root: string,
  settings: Settings & { readonly name?: string },
  name: string | undefined = settings.name,
): 'not allowed' | 'allowed' | 'changed since allowed' => {
  const { providers } = readAllowed(root);
  const key = String(name);
  const record = Object.hasOwn(providers, key) ? providers[key] : undefined;
  if (!record) return 'not allowed';
  const hash = isRecord(record) ? record['hash'] : undefined;
  return hash === settingsHash(settings) ? 'allowed' : 'changed since allowed';
};
