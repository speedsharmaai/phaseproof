// The roles section together with the providers it names, each with the hash of its settings.
import { settingsHash } from '../providers/describe';
import type { Providers } from '../providers/resolve';
import { resolveRoles, type Section } from './resolve';
import type { Outside, Row } from './table';

export type Roles = Section & { readonly present: boolean };

export type RawSection =
  { readonly present: true; readonly raw: unknown } | { readonly present: false };

const hashFor = (providers: Providers['providers'], name: string): string | null => {
  const provider = providers[name];
  return provider ? settingsHash(provider) : null;
};

const signedIn = (row: Row, providers: Providers['providers'], all: readonly Outside[]): Row => {
  const outside = all.filter((other) => other.role === row.role);
  const first = row.first && {
    ...row.first,
    settings: hashFor(providers, row.first.provider),
  };
  return { ...row, ...(first ? { first } : {}), ...(outside.length ? { outside } : {}) };
};

export const assembleRoles = (section: RawSection, loaded: Providers): Roles => {
  const { providers } = loaded;
  const raw = section.present ? section.raw : undefined;
  const resolved = resolveRoles(raw, Object.keys(providers));
  const outside = resolved.outside.map((other) => ({
    ...other,
    settings: hashFor(providers, other.provider),
  }));
  const table = resolved.table.map((row) => signedIn(row, providers, outside));
  const usesProviders = outside.length > 0 || table.some((row) => row.first);
  return {
    present: section.present,
    table,
    outside,
    problems: [...resolved.problems, ...(usesProviders ? loaded.problems : [])],
  };
};
