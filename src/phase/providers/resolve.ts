// The parser of the "providers" section of the config.
import { isRecord } from '../../kernel';
import { BUILTIN, withLimits, type Provider, type Settings } from './settings';
import { providerProblems, type Problem } from './validate';

type Entry = Readonly<Record<string, unknown>>;

export type Providers = {
  readonly providers: Record<string, Provider>;
  readonly problems: Problem[];
};

// A setting of the same kind changes the built in one; another kind replaces it.
const merged = (name: string, entry: Entry | undefined): Entry => {
  const base = BUILTIN[name];
  if (entry === undefined) return { ...base };
  const isSameKind = entry['kind'] === undefined || entry['kind'] === base?.kind;
  return isSameKind ? { ...base, ...entry } : { ...entry };
};

// The checks above are what make an entry settings.
const isSettings = (entry: Entry, problems: readonly Problem[]): entry is Settings =>
  problems.length === 0;

type One = { readonly problems: readonly Problem[]; readonly provider?: Provider };

const resolveOne = (name: string, entry: unknown): One => {
  if (entry !== undefined && !isRecord(entry)) {
    return { problems: [{ key: `providers.${name}`, message: 'must be an object' }] };
  }
  const settings = merged(name, entry);
  const problems = providerProblems(name, settings);
  return isSettings(settings, problems)
    ? { problems, provider: withLimits(settings) }
    : { problems };
};

export const resolveProviders = (raw: unknown): Providers => {
  const given = isRecord(raw) ? raw : {};
  const notObject =
    raw !== undefined && !isRecord(raw)
      ? [{ key: 'providers', message: 'must be an object with one entry per provider' }]
      : [];
  const names = [...new Set([...Object.keys(BUILTIN), ...Object.keys(given)])];
  const resolved = names.map((name) => [name, resolveOne(name, given[name])] as const);
  return {
    providers: Object.fromEntries(
      resolved.flatMap(([name, one]) => (one.provider ? [[name, one.provider]] : [])),
    ),
    problems: [...notObject, ...resolved.flatMap(([, one]) => one.problems)],
  };
};
