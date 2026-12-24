// The {{capture.field}} references a step holds.
import { isRecord } from '../../kernel';
import { MAX_NESTING, REF } from './limits';

type Span = { readonly low: number; readonly high: number };

// The first of the sorted places at or after `from`, found by halving.
const firstFrom = (places: readonly number[], from: number, span: Span): number => {
  const { low, high } = span;
  if (low >= high) return places[low] ?? -1;
  const middle = (low + high) >> 1;
  const rest = (places[middle] ?? 0) < from ? { low: middle + 1, high } : { low, high: middle };
  return firstFrom(places, from, rest);
};

const inText = (text: string): readonly string[] => {
  // Where "}}" starts, overlapping ones too.
  const ends = [...text.matchAll(/\}(?=\})/g)].map((match) => match.index);
  return [...text.matchAll(/\{\{/g)].flatMap(({ index }) => {
    const end = firstFrom(ends, index + 2, { low: 0, high: ends.length });
    if (end < 0) return [];
    const token = text.slice(index + 2, end).trim();
    return token.length <= 100 && REF.test(token) ? [token] : [];
  });
};

export const referencesIn = (value: unknown, depth = 0): readonly string[] => {
  if (typeof value === 'string') return inText(value);
  if (!Array.isArray(value) && !isRecord(value)) return [];
  if (depth > MAX_NESTING) throw new RangeError('the file is nested too deeply');
  const inner: readonly unknown[] = Array.isArray(value) ? value : Object.values(value);
  return inner.flatMap((each) => referencesIn(each, depth + 1));
};

export const captureOf = (token: string): string => token.split('.')[0] ?? token;
