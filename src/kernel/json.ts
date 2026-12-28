// The one place JSON is parsed. The answer is unknown until a parser has read it.
export const parseJson = (text: string): unknown => JSON.parse(text);

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Keys in one fixed order, so two equal values give the same text. Signed hashes are made from it,
// so what JSON cannot write stays as it was: undefined, which `join` leaves out of a list.
export const canonicalJson = (value: unknown): string | undefined => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (!isRecord(value)) return JSON.stringify(value);
  const pairs = Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
  return `{${pairs.join(',')}}`;
};

const MAX_LEVELS = 1000;

const heldIn = (value: unknown): readonly unknown[] =>
  (value !== null && typeof value === 'object' ? Object.values(value) : []).filter(
    (held) => typeof held === 'object' && held !== null,
  );

const goesDeeper = (level: readonly unknown[], left: number): boolean => {
  if (!level.length) return false;
  return left === 0 || goesDeeper(level.flatMap(heldIn), left - 1);
};

// Nested so deep that walking it can run out of stack. No file phaseproof reads is.
export const isTooDeep = (value: unknown): boolean => goesDeeper([value], MAX_LEVELS);

export const isOneOf = <T>(values: readonly T[], value: unknown): value is T =>
  values.some((known) => known === value);
