// Where the known values sit in one text: ranges of code units that do not overlap, in order.
import { ordinary } from './ordinary';
import { MIN_LENGTH } from './variants';

// A shorter start of a secret at the end of a text is more likely a word of its own: /orders,
// with a bucket called orders-v2.
const MIN_CUT = 8;

export type Span = readonly [start: number, end: number];

type Sized = { readonly set: Set<string>; readonly ends: Set<number> };

// By their first characters, and then by length with the longest first.
export type Index = ReadonlyMap<string, readonly (readonly [number, Sized])[]>;

const sizesOf = (values: readonly string[]): readonly (readonly [number, Sized])[] => {
  const sizes = new Map<number, Sized>();
  for (const value of values) {
    const sized = sizes.get(value.length) ?? { set: new Set<string>(), ends: new Set<number>() };
    sized.set.add(value);
    sized.ends.add(value.charCodeAt(value.length - 1));
    sizes.set(value.length, sized);
  }
  return [...sizes].sort((first, second) => second[0] - first[0]);
};

export const indexValues = (values: readonly string[]): Index => {
  const byHead = new Map<string, string[]>();
  for (const value of values) {
    const head = value.slice(0, MIN_LENGTH);
    const group = byHead.get(head) ?? [];
    group.push(value);
    byHead.set(head, group);
  }
  return new Map([...byHead].map(([head, group]) => [head, sizesOf(group)]));
};

// Every position of a text, with the characters that start there: a match of no width moves on by
// one, so values that overlap are all seen.
const HEADS = new RegExp(`(?=([\\s\\S]{${MIN_LENGTH}}))`, 'g');

type Place = { readonly text: string; readonly start: number };

const longestAt = ({ text, start }: Place, sizes: ReturnType<Index['get']>): number => {
  // The last character is looked at first: it spares a copy of the text for nearly every length
  // that cannot match.
  const hit = sizes?.find(
    ([length, { set, ends }]) =>
      ends.has(text.charCodeAt(start + length - 1)) && set.has(text.slice(start, start + length)),
  );
  return hit ? hit[0] : 0;
};

export const knownSpans = (text: string, index: Index): readonly Span[] => {
  const spans: Span[] = [];
  for (const { index: start, 1: head = '' } of text.matchAll(HEADS)) {
    const length = longestAt({ text, start }, index.get(head));
    if (length === 0) continue;
    const last = spans.at(-1);
    if (last && start < last[1]) spans.splice(-1, 1, [last[0], Math.max(last[1], start + length)]);
    else spans.push([start, start + length]);
  }
  return spans;
};

const asPattern = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Where the text ends with the beginning of this secret: an earlier length limit cut it there.
const cutStart = (text: string, secret: string, services: readonly string[]): number | null => {
  const from = Math.max(0, text.length - secret.length + 1);
  const tail = text.slice(from);
  const head = secret.slice(0, MIN_CUT);
  // Nearly every secret stops here, before anything is made for it.
  if (!tail.includes(head)) return null;
  for (const { index } of tail.matchAll(new RegExp(`(?=${asPattern(head)})`, 'g'))) {
    const begun = tail.slice(index);
    if (!secret.startsWith(begun)) continue;
    // http://localhost:3000 is an address of its own, though a secret one may start with it.
    if (!begun.includes('://') || !ordinary('', begun, services)) return from + index;
  }
  return null;
};

export const withCutOff = (
  spans: readonly Span[],
  text: string,
  cut: { readonly secrets: readonly string[]; readonly services: readonly string[] },
): readonly Span[] => {
  const starts = cut.secrets.flatMap((secret) => cutStart(text, secret, cut.services) ?? []);
  if (starts.length === 0) return spans;
  const start = Math.min(...starts);
  const before = spans.filter((span) => span[0] < start);
  const last = before.at(-1);
  if (!last || last[1] <= start) return [...before, [start, text.length]];
  return [...before.slice(0, -1), [last[0], text.length]];
};
