// Methods and the names that are given a function, each where its declaration starts.
import { bodyAfterParams, bodyOfValue, type Body } from './bodies';
import { afterGenerics, afterType } from './ends';
import type { Shape } from './shape';
import type { Token } from './tokens';

export type Declared = {
  // The first token of the declaration, modifiers included.
  readonly head: number;
  readonly name: number;
  readonly body: Body;
};

const MODIFIERS: ReadonlySet<string> = new Set(
  (
    'async static public private protected readonly override abstract accessor get set * ' +
    'declare export default'
  ).split(' '),
);
const AFTER_MEMBER: ReadonlySet<string> = new Set(['', '{', ',', ';', '}', ')']);

// `@a`, `@a.b` and `@a(c)` before a token: where the first of them starts, else the token itself.
const overDecorator = (shape: Shape, at: number): number => {
  const end = shape.text(at - 1) === ')' ? shape.partner(at - 1) - 1 : at - 1;
  const steps = Array.from({ length: 8 }, (_, step) => end - 2 * step);
  const first = steps.find((name) => shape.text(name - 1) !== '.') ?? -1;
  const isName = shape.tokens[first]?.kind === 'word';
  return isName && shape.text(first - 1) === '@' ? first - 1 : at;
};

const overDecorators = (shape: Shape, at: number): number =>
  Array.from({ length: 16 }).reduce<number>((head) => overDecorator(shape, head), at);

// Back over modifiers, which the name itself is never taken for, and then over decorators.
export const headBefore = (shape: Shape, name: number): number => {
  const before = Array.from({ length: Math.min(name, 8) }, (_, at) => name - 1 - at);
  const other = before.find((at) => !MODIFIERS.has(shape.text(at)));
  return overDecorators(shape, other === undefined ? name - before.length : other + 1);
};

const isInMembers = (shape: Shape, at: number): boolean => {
  const around = shape.parent(at);
  if (shape.text(around) !== '{') return false;
  const kind = shape.brace(around);
  return kind === 'class' || kind === 'object';
};

const startsMember = (shape: Shape, head: number): boolean =>
  AFTER_MEMBER.has(shape.text(head - 1)) || (shape.tokens[head]?.isAfterNewline ?? false);

// A word, a quoted name, or the `]` of a computed one.
const isName = (token: Token | undefined): boolean =>
  token !== undefined && (token.kind !== 'punct' || token.text === ']');

// From the name, over `?` and the generics, to the `(` of the parameters.
const paramsAfter = (shape: Shape, name: number): number | null => {
  const open = afterGenerics(shape, shape.text(name + 1) === '?' ? name + 2 : name + 1);
  return shape.text(open) === '(' && isInMembers(shape, name) ? open : null;
};

export const methodAt = (shape: Shape, name: number): Declared | null => {
  const token = shape.tokens[name];
  const open = isName(token) ? paramsAfter(shape, name) : null;
  if (open === null) return null;
  const head = headBefore(shape, token?.text === ']' ? shape.partner(name) : name);
  const body = startsMember(shape, head) ? bodyAfterParams(shape, open) : null;
  return body ? { head, name, body } : null;
};

// Where the value of `name` starts: after `=`, past a type, or after the `:` of a property.
const valueOf = (shape: Shape, name: number, isTyped: boolean): number | null => {
  const mark = ['?', '!'].includes(shape.text(name + 1)) ? name + 2 : name + 1;
  if (shape.text(mark) === '=') return mark + 1;
  if (shape.text(mark) !== ':') return null;
  if (!isTyped) return mark + 1;
  const equals = afterType(shape, { from: mark + 1, isEnd: (text) => text === '=' });
  return equals === null ? null : equals + 1;
};

// `a.b.c`: back to `a`.
const chainStart = (shape: Shape, name: number): number => {
  const steps = Array.from({ length: 8 }, (_, at) => name - 2 * (at + 1));
  const other = steps.find((at) => shape.text(at + 1) !== '.');
  return other === undefined ? name : other + 2;
};

type Holder = { readonly head: number; readonly isTyped: boolean };

const holderOf = (shape: Shape, name: number): Holder | null => {
  const before = shape.text(name - 1);
  if (before === 'const') return { head: headBefore(shape, name - 1), isTyped: true };
  if (before === '.') return { head: chainStart(shape, name), isTyped: true };
  if (!isInMembers(shape, name)) return null;
  const head = headBefore(shape, name);
  const isClass = shape.brace(shape.parent(name)) === 'class';
  return startsMember(shape, head) ? { head, isTyped: isClass } : null;
};

// A function given to a constant or to a property.
export const givenAt = (shape: Shape, name: number): Declared | null => {
  const token = shape.tokens[name];
  if (!token || (token.kind !== 'word' && token.kind !== 'text')) return null;
  const holder = holderOf(shape, name);
  const value = holder && valueOf(shape, name, holder.isTyped);
  const body = value === null ? null : bodyOfValue(shape, value);
  return holder && body ? { head: holder.head, name, body } : null;
};
