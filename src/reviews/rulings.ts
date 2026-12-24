// What a code review says about each fact, in its Facts section.
import type { Fact } from './facts';

const RULING =
  /^\s*(?:[-*+]|\d+[.)])\s*\[([0-9a-f]{10})\][ \t]*(?:[^\s:]+:\d+[ \t]*[-–—:]+[ \t]*|(?:[-–—:][ \t]*)*)(holds|broken|outdated)\b(?![ \t]*\|)/i;
const ANY_ID = /^\s*(?:[-*+]|\d+[.)])\s*\[([0-9a-f]{10})\]/i;
// The list of the facts as they were given, copied back.
const GIVEN = /\((?:not checked by a gate yet|checked at the phase \d+ gate)\)\s*$/i;
const TEMPLATE = /\b(?:holds|broken|outdated)\s*[|/]\s*(?:holds|broken|outdated)\b/i;
// The worst first: it wins when a fact is ruled on twice.
const WORDS = ['broken', 'outdated', 'holds'] as const;
export type Ruling = (typeof WORDS)[number];

// The level of the heading the Facts section has, 0 for none, or null outside it.
type Level = number | null;

const isClosed = (level: Level, hashes: number | undefined): boolean =>
  hashes !== undefined && level !== null && (level === 0 || hashes <= level);

const levelAfter = (level: Level, line: string): Level => {
  const hashes = /^(#{1,6})\s/.exec(line)?.[1]?.length;
  if (/^(?:#{1,6}\s+)?facts\b[^a-z]*$/i.test(line.trim())) return hashes ?? 0;
  return isClosed(level, hashes) ? null : level;
};

type Section = { readonly level: Level; readonly lines: string[] };

const factLines = (text: string): readonly string[] => {
  const before: Section = { level: null, lines: [] };
  return text.split('\n').reduce(({ level, lines }: Section, raw) => {
    const line = raw.replace(/\*\*|`/g, '');
    const next = levelAfter(level, line);
    if (next !== null) lines.push(line);
    return { level: next, lines };
  }, before).lines;
};

// "broken" counts wherever it stands on the line, the others only right after the fact.
const saidOn = (line: string, rest: string): Ruling | undefined => {
  if (TEMPLATE.test(rest)) return undefined;
  if (/\bbroken\b/i.test(rest)) return 'broken';
  const word = RULING.exec(line)?.[2]?.toLowerCase();
  return WORDS.find((known) => known === word);
};

const rulingOn = (line: string): readonly (readonly [string, Ruling])[] => {
  const found = ANY_ID.exec(line);
  if (!found || GIVEN.test(line)) return [];
  const said = saidOn(line, line.slice(found[0].length));
  return said ? [[(found[1] ?? '').toLowerCase(), said]] : [];
};

export const rulings = (review: string | null | undefined): Map<string, Ruling> => {
  const worst = new Map<string, Ruling>();
  for (const [id, said] of factLines(String(review ?? '').replace(/\r/g, '')).flatMap(rulingOn)) {
    const before = worst.get(id);
    if (!before || WORDS.indexOf(said) < WORDS.indexOf(before)) worst.set(id, said);
  }
  return worst;
};

export const brokenRulings = (review: string | null | undefined): string[] =>
  [...rulings(review)].filter(([, said]) => said === 'broken').map(([id]) => id);

export type Judged = {
  readonly holds: Fact[];
  readonly broken: Fact[];
  readonly outdated: Fact[];
  readonly unruled: Fact[];
};

// A fact counts as broken even if the change is not one it is bound to.
export const judge = (
  facts: readonly Fact[],
  bound: readonly Fact[],
  review: string | null | undefined,
): Judged => {
  const said = rulings(review);
  return {
    holds: bound.filter((fact) => said.get(fact.id) === 'holds'),
    broken: facts.filter((fact) => said.get(fact.id) === 'broken'),
    outdated: bound.filter((fact) => said.get(fact.id) === 'outdated'),
    unruled: bound.filter((fact) => !said.has(fact.id)),
  };
};
