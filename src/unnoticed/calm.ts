// Whether working out a value runs nothing. A function in it does not run until it is called.
import { bodyOfArrow, bodyOfFunction, type Body } from './bodies';
import type { Shape } from './shape';

const ACTS: ReadonlySet<string> = new Set(
  'new await yield delete = += -= ++ -- @ import'.split(' '),
);
// A `(` after one of these words groups; after any other word it calls.
const NOT_CALLED: ReadonlySet<string> = new Set('typeof void in of instanceof'.split(' '));

const isCall = (shape: Shape, at: number): boolean => {
  const token = shape.tokens[at];
  const before = shape.tokens[at - 1];
  const isOpen = token?.text === '(' || (token?.kind === 'text' && token.text.startsWith('`'));
  if (!isOpen || !before) return false;
  if (before.kind === 'word') return !NOT_CALLED.has(before.text);
  return [')', ']', '?.', '>', '}'].includes(before.text);
};

const bodyAt = (shape: Shape, at: number): Body | null => {
  if (shape.text(at) === '=>') return bodyOfArrow(shape, at);
  return shape.text(at) === 'function' ? bodyOfFunction(shape, at) : null;
};

// Where to look next, or null where something runs.
const nextAfter = (shape: Shape, at: number): number | null => {
  const body = bodyAt(shape, at);
  if (body) return body.to + 1;
  const runs = ACTS.has(shape.text(at)) || isCall(shape, at) || shape.tokens[at]?.isElement;
  return runs ? null : at + 1;
};

export const isCalm = (shape: Shape, from: number, to: number): boolean => {
  const visit = [from];
  for (const at of visit) {
    if (at > to) return true;
    const next = nextAfter(shape, at);
    if (next === null) return false;
    visit.push(next);
  }
  return true;
};
