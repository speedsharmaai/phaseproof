// The parser of the "providers" section of the config.
import { isRecord } from '../../kernel';
import { BUILTIN, withLimits, type Provider } from './settings';
import { isSettings, providerProblems, type Problem } from './validate';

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

type One =
  | { readonly state: 'sound'; readonly provider: Provider }
  | { readonly state: 'refused'; readonly problems: readonly Problem[] };

const refused = (problems: readonly Problem[]): One => ({ state: 'refused', problems });

const resolveOne = (name: string, entry: unknown): One => {
  if (entry !== undefined && !isRecord(entry)) {
    return refused([{ key: `providers.${name}`, message: 'must be an object' }]);
  }
  const settings = merged(name, entry);
  return isSettings(settings, name)
    ? { state: 'sound', provider: withLimits(settings) }
    : refused(providerProblems(name, settings));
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
      resolved.flatMap(([name, one]) => (one.state === 'sound' ? [[name, one.provider]] : [])),
    ),
    problems: [
      ...notObject,
      ...resolved.flatMap(([, one]) => (one.state === 'refused' ? one.problems : [])),
    ],
  };
};
