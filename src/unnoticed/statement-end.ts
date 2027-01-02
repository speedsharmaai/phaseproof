// The last token of the statement, or of the value, that goes on from a token.
import { startsNewStatement } from './ends';
import { past, type Shape } from './shape';

const STOPS: ReadonlySet<string> = new Set([';', ')', ']', '}']);

export const statementEnd = (shape: Shape, from: number): number => {
  const visit = [from];
  for (const at of visit) {
    const isOver = at > from && startsNewStatement(shape, at);
    if (at >= shape.tokens.length || STOPS.has(shape.text(at)) || isOver) return at - 1;
    visit.push(past(shape, at));
  }
  return shape.tokens.length - 1;
};
