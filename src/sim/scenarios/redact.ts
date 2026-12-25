// Replaces what reads like a secret in a request or response before it is written down.
export const SECRET_KEY =
  /(?:secret|token|password|passwd|authorization|api[-_]?key|credential|signature|cookie|session)/i;
const SECRET_VALUE =
  /^(?:(?:Bearer|Basic)\s+\S+|(?:sk|pk|rk|ghp|gho|xox[abps])[-_][\w-]{8,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)$/;
export const REDACTED = '<redacted>';

export const MAX_DEPTH = 64;

type Place = {
  // Names of fields the manifest says are secret, in lower case.
  readonly named: ReadonlySet<string>;
  readonly isHeaders: boolean;
  readonly depth: number;
};

const entryOf = (name: string, value: unknown, place: Place): readonly [string, unknown] => {
  if (SECRET_KEY.test(name) || place.named.has(name.toLowerCase())) return [name, REDACTED];
  if (place.isHeaders) return [name, name.toLowerCase() === 'content-type' ? value : REDACTED];
  const below = { ...place, isHeaders: /^headers$/i.test(name), depth: place.depth + 1 };
  return [name, walk(value, below)];
};

// Below MAX_DEPTH a value is replaced, not walked, so any depth is safe.
const walk = (value: unknown, place: Place): unknown => {
  if (typeof value === 'string') return SECRET_VALUE.test(value.trim()) ? REDACTED : value;
  if (value === null || typeof value !== 'object') return value;
  if (place.depth > MAX_DEPTH) return '<too deep>';
  if (Array.isArray(value)) {
    const below = { ...place, depth: place.depth + 1 };
    return value.map((item: unknown) => walk(item, below));
  }
  return Object.fromEntries(
    Object.entries(value).map(([name, held]) => entryOf(name, held, place)),
  );
};

export const redact = (value: unknown, names: readonly string[] = []): unknown => {
  const named = new Set(names.map((name) => name.toLowerCase()));
  return walk(value, { named, isHeaders: false, depth: 0 });
};
