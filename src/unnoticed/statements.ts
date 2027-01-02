// The statements that take something from another file, and the names they bind.
import { startsNewStatement } from './ends';
import { isImportStatement, statementAt } from './imports';
import type { Shape } from './shape';

export type Link = {
  // The first and the last token of it.
  readonly first: number;
  readonly last: number;
  readonly binds: readonly string[];
};

const DECLARES: ReadonlySet<string> = new Set(['const', 'let', 'var', 'export']);

const isInBlock = (shape: Shape, at: number): boolean => {
  const around = shape.parent(at);
  if (around < 0) return true;
  const kind = shape.brace(around);
  return shape.text(around) === '{' && (kind === 'block' || kind === 'class');
};

const startsStatement = (shape: Shape, at: number): boolean =>
  isInBlock(shape, at) &&
  (at === 0 ||
    at - 1 === shape.parent(at) ||
    shape.text(at - 1) === ';' ||
    startsNewStatement(shape, at));

// The token itself or the nearest bracket around it that stands in a block.
const inBlock = (shape: Shape, from: number): number => {
  const visit = [from];
  for (const at of visit) if (!isInBlock(shape, at)) visit.push(shape.parent(at));
  return visit.at(-1) ?? from;
};

// The first token of each statement, by the bracket it stands in, found once for the file.
type Starts = ReadonlyMap<number, readonly number[]>;

const startsIn = (shape: Shape): Starts => {
  const found = new Map<number, number[]>();
  for (const at of shape.tokens.keys()) {
    if (!startsStatement(shape, at)) continue;
    const list = found.get(shape.parent(at)) ?? [];
    list.push(at);
    found.set(shape.parent(at), list);
  }
  return found;
};

// How many of the ordered places are not after `at`.
const upTo = (places: readonly number[], at: number): number => {
  const between = (low: number, high: number): number => {
    if (low >= high) return low;
    const middle = (low + high) >> 1;
    return (places[middle] ?? at) <= at ? between(middle + 1, high) : between(low, middle);
  };
  return between(0, places.length);
};

// The statement around a token, as the first and the last token of it.
const around = (shape: Shape, starts: Starts, token: number): readonly [number, number] => {
  const at = inBlock(shape, token);
  const outer = shape.parent(at);
  const close = outer < 0 ? shape.tokens.length : shape.partner(outer);
  const places = starts.get(outer) ?? [];
  const count = upTo(places, at);
  return [places[count - 1] ?? at, (places[count] ?? close) - 1];
};

const wordsBetween = (shape: Shape, from: number, to: number): readonly string[] =>
  shape.tokens
    .slice(from, to)
    .filter(({ kind, text }) => kind === 'word' && !DECLARES.has(text))
    .map(({ text }) => text);

// `const a = require(x)` binds `a`. `exports.a = require(x)` writes a property and binds nothing.
const assigned = (shape: Shape, first: number, last: number): readonly string[] => {
  const step = shape.tokens.slice(first, last + 1).findIndex(({ text }) => text === '=');
  if (step < 0) return [];
  const equals = first + step;
  const isProperty = shape.tokens.slice(first, equals).some(({ text }) => text === '.');
  return isProperty ? [] : wordsBetween(shape, first, equals);
};

// The parameters of `.then((a) => ...)`, which get what an `import()` gives.
const thenBound = (shape: Shape, first: number, last: number): readonly string[] =>
  shape.tokens.slice(first, last).flatMap(({ text }, step) => {
    const at = first + step;
    if (text !== 'then' || shape.text(at + 1) !== '(') return [];
    const arrow = shape.tokens.findIndex((token, each) => each > at && token.text === '=>');
    return arrow < 0 ? [] : wordsBetween(shape, at + 2, arrow);
  });

const isCall = (shape: Shape, at: number): boolean =>
  ['require', 'import'].includes(shape.text(at)) &&
  shape.text(at + 1) === '(' &&
  shape.text(at - 1) !== '.';

const callAt = (shape: Shape, starts: Starts, at: number): Link => {
  const [first, last] = around(shape, starts, at);
  const binds = [...assigned(shape, first, last), ...thenBound(shape, first, last)];
  return { first, last, binds };
};

// The `from` of `export { a } from` and `export * as b from`, with the name of the file.
const passedOn = (shape: Shape, at: number): Link | null => {
  if (shape.text(at) !== 'export' || !['{', '*'].includes(shape.text(at + 1))) return null;
  const afterList = shape.text(at + 1) === '{' ? shape.partner(at + 1) + 1 : at + 2;
  const from = shape.text(afterList) === 'as' ? afterList + 2 : afterList;
  return shape.text(from) === 'from' ? { first: at, last: from + 1, binds: [] } : null;
};

const importAt = (shape: Shape, at: number): Link | null => {
  const statement = isImportStatement(shape, at) ? statementAt(shape, at) : null;
  if (!statement) return null;
  const { first, last, bindings } = statement;
  return { first, last, binds: bindings.map(({ local }) => local) };
};

export const linksOf = (shape: Shape): readonly Link[] => {
  const starts = startsIn(shape);
  return shape.tokens.flatMap((_, at): readonly Link[] => {
    if (isCall(shape, at)) return [callAt(shape, starts, at)];
    const link = importAt(shape, at) ?? passedOn(shape, at);
    return link ? [link] : [];
  });
};
