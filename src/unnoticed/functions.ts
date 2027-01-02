// The functions of a file that have a name and are not inside another function.
import { bodyOfArrow, bodyOfFunction, type Body } from './bodies';
import { givenAt, headBefore, methodAt, type Declared } from './members';
import { past, shapeOf, type Shape } from './shape';
import type { Token } from './tokens';
import { STATEMENTS } from './words';

export type Named = {
  // Lines of the file, from 1.
  readonly line: number;
  readonly endLine: number;
  // What emptying it replaces, and with what.
  readonly start: number;
  readonly end: number;
  readonly empty: string;
};

const DERIVED = '{ super(...arguments); }';
const BEFORE_STATEMENT: ReadonlySet<string> = new Set(['', ';', '{', '}']);

const startsStatement = (shape: Shape, at: number): boolean =>
  (shape.tokens[at]?.isAfterNewline ?? false) || BEFORE_STATEMENT.has(shape.text(at - 1));

const declarationAt = (shape: Shape, keyword: number): Declared | null => {
  if (shape.text(keyword) !== 'function') return null;
  const name = shape.text(keyword + 1) === '*' ? keyword + 2 : keyword + 1;
  const head = headBefore(shape, keyword);
  // One that is passed to a call is a callback, whatever its name.
  if (shape.tokens[name]?.kind !== 'word' || !startsStatement(shape, head)) return null;
  const body = bodyOfFunction(shape, keyword);
  return body ? { head, name, body } : null;
};

// A `=` of its own, and not the end of `>=`.
const isAssignment = (shape: Shape, at: number): boolean => {
  const before = shape.tokens[at - 1];
  const isJoined = before?.end === shape.tokens[at]?.start;
  return shape.text(at) === '=' && !(isJoined && ['<', '>'].includes(before?.text ?? ''));
};

const endsReach = (shape: Shape, at: number): boolean => {
  const token = shape.tokens[at];
  return token?.text === ';' || Boolean(token?.isAfterNewline && STATEMENTS.has(token.text));
};

// The last token that an arrow with no certain end may still hold.
const reachOf = (shape: Shape, arrow: number): number => {
  const around = shape.parent(arrow);
  const close = around < 0 ? shape.tokens.length : shape.partner(around);
  const visit = [arrow + 1];
  for (const at of visit) {
    if (at >= close || endsReach(shape, at)) return Math.min(at, close) - 1;
    visit.push(past(shape, at));
  }
  return close;
};

// A function that is not named still holds what is inside it.
const anyBodyAt = (shape: Shape, at: number): Body | null => {
  const text = shape.text(at);
  if (text === 'function') return bodyOfFunction(shape, at);
  if (text !== '=>') return methodAt(shape, at)?.body ?? null;
  // The arrow of a type has no body: what looks like one ends where the value is given.
  const body = bodyOfArrow(shape, at, isAssignment);
  if (body) return body;
  // Where the end is not certain, all up to the next statement may be inside.
  return { from: at + 1, to: reachOf(shape, at), isBlock: false };
};

const declaredAt = (shape: Shape, at: number): Declared | null =>
  declarationAt(shape, at) ?? methodAt(shape, at) ?? givenAt(shape, at);

// Bodies nest or stand apart, so one pass with the furthest end so far is enough.
const outermost = (shape: Shape): readonly Declared[] => {
  const ends = [-1];
  const found: Declared[] = [];
  const opening = new Map<number, number>();
  for (const at of shape.tokens.keys()) {
    const end = Math.max(ends.at(-1) ?? -1, opening.get(at) ?? -1);
    ends.push(end);
    // What is inside a body is neither listed nor asked for one, which also keeps this linear.
    if (at <= end) continue;
    const declared = declaredAt(shape, at);
    if (declared) found.push(declared);
    const body = anyBodyAt(shape, at);
    if (body) opening.set(body.from, Math.max(body.to, opening.get(body.from) ?? -1));
  }
  return found;
};

// Removing whole lines must not take anything else along.
const ownsLines = (shape: Shape, { head, body }: Declared): boolean => {
  const after = [';', ','].includes(shape.text(body.to + 1)) ? body.to + 2 : body.to + 1;
  const next = shape.tokens[after];
  const first = shape.tokens[head];
  return (first?.isAfterNewline ?? false) && (next?.isAfterNewline ?? true);
};

const emptyOf = (shape: Shape, { name, body }: Declared): string => {
  if (!body.isBlock) return 'undefined';
  const isSuper = shape.text(name) === 'constructor' && shape.isDerived(shape.parent(name));
  return isSuper ? DERIVED : '{}';
};

type Lines = (offset: number) => number;

const linesOf = (source: string): Lines => {
  const breaks = [...source.matchAll(/\n/g)].map(({ index }) => index);
  const count = (offset: number, low: number, high: number): number => {
    if (low >= high) return low + 1;
    const middle = (low + high) >> 1;
    return (breaks[middle] ?? offset) < offset
      ? count(offset, middle + 1, high)
      : count(offset, low, middle);
  };
  return (offset) => count(offset, 0, breaks.length);
};

export const namedFunctions = (source: string, tokens: readonly Token[]): readonly Named[] => {
  const shape = shapeOf(tokens);
  const line = linesOf(source);
  return outermost(shape)
    .filter((declared) => ownsLines(shape, declared))
    .flatMap((declared): readonly Named[] => {
      const head = tokens[declared.head];
      const first = tokens[declared.body.from];
      const last = tokens[declared.body.to];
      if (!head || !first || !last) return [];
      const empty = emptyOf(shape, declared);
      const span = { start: first.start, end: last.end, empty };
      return [{ ...span, line: line(head.start), endLine: line(last.end - 1) }];
    });
};
