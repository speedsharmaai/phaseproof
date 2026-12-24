// Facts about the project that are bound to paths: the lines of docs/learnings.md that end with
// `(applies to: ...)`, and decisions with an `Applies to` line.
import { sha256 } from '../kernel';
import { globMatches } from './glob';

export const LEARNINGS = 'docs/learnings.md';
export const ADR_LINE = 'Applies to';

const ADR_APPLIES = new RegExp(`^\\*\\*${ADR_LINE}:\\*\\*\\s*(.*)$`, 'i');
const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;
const APPLIES = '(applies to:';
const MAX_PATTERN = 200;
const TEXT_MAX = 250;

export type Fact = {
  readonly source: string;
  readonly line: number;
  readonly text: string;
  readonly patterns: readonly string[];
  readonly id: string;
};

type Written = Omit<Fact, 'id'>;

export const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 3)}...` : text;

const patternsOf = (list: string): readonly string[] =>
  list
    .split(',')
    .map((pattern) => pattern.trim().replace(/^`|`$/g, '').replace(/^\.\//, '').trim())
    .filter(
      (pattern) => pattern && pattern.length <= MAX_PATTERN && pattern.toLowerCase() !== 'none',
    );

// A list item whose last brackets say what it applies to.
const learning = (line: string): { readonly text: string; readonly list: string } | null => {
  const end = line.trimEnd();
  if (!end.endsWith(')')) return null;
  const at = [...end.matchAll(/\(applies to:/gi)].at(-1)?.index;
  if (at === undefined) return null;
  const head = BULLET.exec(end.slice(0, at));
  if (!head) return null;
  const text = end.slice(head[0].length, at).trim();
  return text ? { text, list: end.slice(at + APPLIES.length, -1) } : null;
};

// The id changes with what the fact says, so an old ruling does not stick to a new text.
const withId = (fact: Written, body: string = fact.text): Fact => {
  const whole = `${fact.source}\n${body}\n${fact.patterns.join(',')}`;
  return { ...fact, id: sha256(whole).slice(0, 10) };
};

const learned = (source: string, lines: readonly string[]): Fact[] =>
  lines.flatMap((line, index) => {
    const found = learning(line);
    const patterns = found ? patternsOf(found.list) : [];
    if (!found || !patterns.length) return [];
    return [withId({ source, line: index + 1, text: found.text, patterns })];
  });

const decided = (source: string, lines: readonly string[]): Fact[] => {
  const at = lines.findIndex((line) => ADR_APPLIES.test(line));
  const patterns = patternsOf(ADR_APPLIES.exec(lines[at] ?? '')?.[1] ?? '');
  if (!patterns.length) return [];
  const heading = lines.find((line) => /^#\s+\S/.test(line)) ?? source;
  const text = `decision: ${heading.replace(/^#\s+/, '')}. Read it before changing this file`;
  return [withId({ source, line: at + 1, text, patterns }, lines.join('\n'))];
};

export const factsIn = (source: string, text: string): Fact[] => {
  const lines = text.replace(/\r/g, '').split('\n');
  return source === LEARNINGS ? learned(source, lines) : decided(source, lines);
};

const isAbout = (fact: Fact, path: string): boolean =>
  fact.patterns.some((pattern) => globMatches(pattern, path));

// How much of a path a fact names before its first `*`.
const specificity = (fact: Fact, path: string): number =>
  fact.patterns
    .filter((pattern) => globMatches(pattern, path))
    .map((pattern) => (pattern.split('*')[0] ?? '').length)
    .reduce((longest, length) => Math.max(longest, length), 0);

// The facts about one file, the one that names it most closely first.
export const about = (facts: readonly Fact[], path: string): Fact[] =>
  facts
    .filter((fact) => isAbout(fact, path))
    .sort((first, second) => specificity(second, path) - specificity(first, path));

export const covering = (facts: readonly Fact[], paths: readonly string[]): Fact[] =>
  facts.filter((fact) => paths.some((path) => isAbout(fact, path)));

export const describe = (fact: Fact, checked: string): string =>
  `- [${fact.id}] ${fact.source}:${fact.line} ${clip(fact.text, TEXT_MAX)} (${checked})`;
