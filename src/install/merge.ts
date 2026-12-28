// Putting phaseproof's entries into another tool's JSON settings, and taking them out again.
// A record comes from a file, so its shapes are not trusted.
import { attempt, canonicalJson, isRecord, needed, parseJson } from '../kernel';

type Held = Readonly<Record<string, unknown>>;

// The keys to where a tool keeps its hooks. A stored one that is not a list fails as it did.
export const pathTo = (at: unknown): readonly string[] => {
  if (Array.isArray(at)) return at.map((key: unknown) => `${key}`);
  needed(at, 'reduce');
  throw new TypeError('at.reduce is not a function');
};

const getIn = (value: unknown, at: readonly string[]): unknown =>
  at.reduce<unknown>((held, key) => (isRecord(held) ? held[key] : undefined), value);

export const hooksAt = (config: unknown, at: unknown): unknown => getIn(config, pathTo(at));

type Step = { readonly held: Held; readonly key: string; readonly up: Step | undefined };

const recordIn = (held: Held, key: string): Held => {
  const inner = held[key];
  return isRecord(inner) ? inner : {};
};

// A recorded path can be any length, so it is walked down and back up without recursion.
const setIn = (held: Held, at: readonly string[], value: Held): Held => {
  const deepest = at.reduce<Step | undefined>(
    (up, key) => ({ held: up ? recordIn(up.held, up.key) : held, key, up }),
    undefined,
  );
  const built = at.reduceRight<{ readonly value: Held; readonly step: Step | undefined }>(
    ({ value: inner, step }) => ({
      value: step ? { ...step.held, [step.key]: inner } : inner,
      step: step?.up,
    }),
    { value, step: deepest },
  );
  return built.value;
};

const isSame = (one: unknown, other: unknown): boolean =>
  canonicalJson(one) === canonicalJson(other);

export const hasGroup = (list: unknown, group: unknown): boolean =>
  Array.isArray(list) && list.some((held: unknown) => isSame(held, group));

export type Spec = { readonly at: readonly string[]; readonly base?: Held };

const refusal = (file: string, at: readonly string[]): Error => {
  const where = at.join('.') || 'the top';
  const shape =
    at.join('.') === 'hooks' ? '{"hooks": {...}}' : `this tool reads (an object at ${where})`;
  return new Error(
    `${file} does not have the shape ${shape}, so nothing was written. ` +
      'Fix or move it, then run install again',
  );
};

const readConfig = (before: string, file: string): unknown => {
  const parsed = attempt(() => parseJson(before));
  if (parsed.ok) return parsed.value;
  throw new Error(
    `${file} is not valid JSON, so nothing was written. Fix or move it, then run install again`,
    { cause: parsed.error },
  );
};

const checkedConfig = (before: string | null, file: string, at: readonly string[]): Held => {
  if (before === null) return {};
  const config = readConfig(before, file);
  const here = getIn(config, at);
  if (!isRecord(config) || (here !== undefined && !isRecord(here))) throw refusal(file, at);
  return config;
};

const listFor = (events: Held, event: string, file: string): readonly unknown[] => {
  const list = events[event];
  if (list === undefined) return [];
  if (Array.isArray(list)) return list;
  throw new Error(
    `${file}: "${event}" is not a list, so nothing was written. ` +
      'Fix or move the file, then run install again',
  );
};

type Added = { readonly groups: Held; readonly file: string; readonly spec: Spec };

// The new text of the settings file, with phaseproof's entry after whatever is there.
export const mergeHooks = (before: string | null, { groups, file, spec }: Added): string => {
  const { at, base = {} } = spec;
  const config = checkedConfig(before, file, at);
  const here = getIn(config, at);
  const events = isRecord(here) ? here : {};
  const added = Object.entries(groups).map(
    ([event, group]) => [event, [...listFor(events, event, file), group]] as const,
  );
  const next = { ...events, ...Object.fromEntries(added) };
  return `${JSON.stringify(setIn({ ...base, ...config }, at, next), null, 2)}\n`;
};

// Keys the tool's own base (a `version`) put into the file, which come out again with the last
// entry.
export const addedKeys = (before: string | null, spec: Spec): string[] => {
  const parsed = attempt(() => parseJson(before ?? '{}'));
  const config = parsed.ok ? parsed.value : {};
  return Object.keys(spec.base ?? {}).filter((key) => !(isRecord(config) && key in config));
};

type Removal = { readonly groups: unknown; readonly at: readonly string[] };

const withoutGroups = (events: unknown, groups: unknown): Held => {
  const entries = Object.entries(Object(events ?? {}));
  const kept = entries.map(([event, list]) => {
    const ours = groups === null || groups === undefined ? undefined : Object(groups)[event];
    const isOurs = (held: unknown): boolean => ours !== undefined && isSame(held, ours);
    return [event, Array.isArray(list) ? list.filter((held) => !isOurs(held)) : list] as const;
  });
  return Object.fromEntries(kept.filter(([, list]) => !Array.isArray(list) || list.length));
};

export const removeGroups = (config: Held, { groups, at }: Removal): Held => {
  const events = withoutGroups(getIn(config, at), groups);
  if (Object.keys(events).length) return setIn(config, at, events);
  const [first] = at;
  if (first === undefined) return {};
  return Object.fromEntries(Object.entries(config).filter(([key]) => key !== first));
};

const withoutEmpty = (value: unknown, at: readonly string[]): unknown => {
  const inner = getIn(value, at);
  const [first] = at;
  if (first === undefined || !isRecord(value) || !isRecord(inner)) return value;
  if (Object.keys(inner).length) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== first));
};

// Whether the config is what it was before, ignoring an empty hooks object that removing the last
// entry takes out with it. `before` is what the record holds, whatever that is.
export const isSameAsBefore = (before: unknown, now: Held, at: unknown): boolean => {
  const same = attempt(() => {
    const path = pathTo(at);
    const was = withoutEmpty(Reflect.apply(parseJson, undefined, [before]), path);
    return isSame(was, withoutEmpty(now, path));
  });
  return same.ok && same.value;
};
