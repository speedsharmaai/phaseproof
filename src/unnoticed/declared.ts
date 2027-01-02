// One whole declaration that code can lose without a trace: its name and where it ends.
import { bodyAfterParams, bodyOfFunction } from './bodies';
import { isCalm } from './calm';
import { afterGenerics, afterType, expressionEnd } from './ends';
import type { Shape } from './shape';
import type { Token } from './tokens';

export type Declaration = { readonly name: string; readonly last: number };

const MEMBER_WORDS: ReadonlySet<string> = new Set(
  'private static readonly override accessor async get set * public protected declare'.split(' '),
);

const ended = (shape: Shape, last: number): number =>
  shape.text(last + 1) === ';' ? last + 1 : last;

const named = (shape: Shape, name: number, last: number | null): Declaration | null =>
  last === null || shape.tokens[name]?.kind !== 'word'
    ? null
    : { name: shape.text(name), last: ended(shape, last) };

const functionAt = (shape: Shape, first: number): Declaration | null => {
  const keyword = shape.text(first) === 'async' ? first + 1 : first;
  if (shape.text(keyword) !== 'function') return null;
  const name = shape.text(keyword + 1) === '*' ? keyword + 2 : keyword + 1;
  return named(shape, name, bodyOfFunction(shape, keyword)?.to ?? null);
};

// The end of `= value`, when working the value out runs nothing.
const calmValue = (shape: Shape, equals: number): number | null => {
  const to = expressionEnd(shape, equals + 1);
  return to !== null && isCalm(shape, equals + 1, to) ? to : null;
};

// One name only: `const a = 1, b = 2` ends at the comma, and is tried.
const constantAt = (shape: Shape, first: number): Declaration | null => {
  if (shape.text(first) !== 'const') return null;
  const equals = afterType(shape, { from: first + 2, isEnd: (text) => text === '=' });
  const to = equals === null ? null : calmValue(shape, equals);
  if (to === null || shape.text(to + 1) === ',') return null;
  return named(shape, first + 1, to);
};

// `name: Type`, with or without a value.
const typedEnd = (shape: Shape, mark: number): number | null => {
  const isEnd = (text: string): boolean => text === '=' || text === ';';
  const end = afterType(shape, { from: mark + 1, isEnd });
  if (end === null) return null;
  return shape.text(end) === '=' ? calmValue(shape, end) : end - 1;
};

// A name with nothing after it is a whole field too.
const isOver = (next: Token | undefined): boolean =>
  next === undefined || next.text === ';' || next.text === '}' || next.isAfterNewline;

const fieldEnd = (shape: Shape, name: number): number | null => {
  const marked = ['?', '!'].includes(shape.text(name + 1)) ? name + 1 : name;
  const next = shape.tokens[marked + 1];
  if (next?.text === '=') return calmValue(shape, marked + 1);
  if (next?.text === ':') return typedEnd(shape, marked + 1);
  return isOver(next) ? marked : null;
};

// The name of a member that only the class itself can reach.
const privateName = (shape: Shape, first: number): number | null => {
  const words = shape.tokens.slice(first, first + 6);
  const name = first + words.findIndex(({ text }) => !MEMBER_WORDS.has(text));
  if (name < first || shape.text(name) === 'constructor') return null;
  const isMarked = words.slice(0, name - first).some(({ text }) => text === 'private');
  return isMarked || shape.text(name).startsWith('#') ? name : null;
};

const memberAt = (shape: Shape, first: number): Declaration | null => {
  const name = privateName(shape, first);
  if (name === null) return null;
  const open = afterGenerics(shape, name + 1);
  const end = shape.text(open) === '(' ? bodyAfterParams(shape, open)?.to : fieldEnd(shape, name);
  return named(shape, name, end ?? null);
};

const isDecorated = (shape: Shape, first: number): boolean => {
  const before = shape.text(first - 1) === ')' ? shape.partner(first - 1) - 1 : first - 1;
  const names = Array.from({ length: 6 }, (_, at) => before - at);
  const start = names.find((at) => shape.tokens[at]?.kind !== 'word' && shape.text(at) !== '.');
  return start !== undefined && shape.text(start) === '@';
};

export const declarationFrom = (shape: Shape, first: number): Declaration | null => {
  const around = shape.parent(first);
  const kind = around < 0 ? 'block' : shape.brace(around);
  if (shape.text(around) !== '{' && around >= 0) return null;
  if (kind === 'class') return isDecorated(shape, first) ? null : memberAt(shape, first);
  if (kind !== 'block') return null;
  return functionAt(shape, first) ?? constantAt(shape, first);
};
