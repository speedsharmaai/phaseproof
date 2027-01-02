// The body of one function, by the token it starts from.
import { afterGenerics, afterType, expressionEnd, opensBody, type Cut } from './ends';
import type { Shape } from './shape';

export type Body = {
  readonly from: number;
  // The last token of it.
  readonly to: number;
  readonly isBlock: boolean;
};

const blockAt = (shape: Shape, from: number): Body => ({
  from,
  to: shape.partner(from),
  isBlock: true,
});

// From the `(` of the parameters: a return type, and the body in braces.
export const bodyAfterParams = (shape: Shape, open: number): Body | null => {
  if (shape.text(open) !== '(') return null;
  const after = shape.partner(open) + 1;
  if (shape.text(after) === '{') return blockAt(shape, after);
  if (shape.text(after) !== ':') return null;
  const brace = afterType(shape, { from: after + 1, isEnd: opensBody });
  return brace === null ? null : blockAt(shape, brace);
};

// From the word `function`.
export const bodyOfFunction = (shape: Shape, keyword: number): Body | null => {
  const star = shape.text(keyword + 1) === '*' ? keyword + 2 : keyword + 1;
  const name = shape.tokens[star]?.kind === 'word' ? star + 1 : star;
  return bodyAfterParams(shape, afterGenerics(shape, name));
};

// From the `=>`.
export const bodyOfArrow = (shape: Shape, arrow: number, isCut?: Cut): Body | null => {
  const from = arrow + 1;
  if (shape.text(from) === '{') return blockAt(shape, from);
  const to = expressionEnd(shape, from, isCut);
  return to === null || to < from ? null : { from, to, isBlock: false };
};

const arrowAfter = (shape: Shape, from: number): number | null => {
  const head = afterGenerics(shape, from);
  if (shape.text(head) !== '(') {
    return shape.tokens[head]?.kind === 'word' && shape.text(head + 1) === '=>' ? head + 1 : null;
  }
  const after = shape.partner(head) + 1;
  if (shape.text(after) === '=>') return after;
  if (shape.text(after) !== ':') return null;
  return afterType(shape, { from: after + 1, isEnd: (text) => text === '=>' });
};

// `.bind(x)` or a call makes the value something else than the function.
const isUsedFurther = (shape: Shape, to: number): boolean =>
  ['.', '?.', '('].includes(shape.text(to + 1)) ||
  (shape.text(to + 1) === '[' && !shape.tokens[to + 1]?.isAfterNewline);

// A value that is a function and nothing else.
export const bodyOfValue = (shape: Shape, from: number): Body | null => {
  const isAsync = shape.text(from) === 'async' && shape.text(from + 1) !== '=>';
  const start = isAsync ? from + 1 : from;
  const arrow = shape.text(start) === 'function' ? null : arrowAfter(shape, start);
  if (arrow !== null) return bodyOfArrow(shape, arrow);
  const body = shape.text(start) === 'function' ? bodyOfFunction(shape, start) : null;
  return body && !isUsedFurther(shape, body.to) ? body : null;
};
