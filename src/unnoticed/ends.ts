// Where an expression, a type or the head of a function ends. Null where that is not certain.
import { past, type Shape } from './shape';
import { MAX_HEAD, STATEMENTS } from './words';
import type { Token } from './tokens';

const STOPS: ReadonlySet<string> = new Set([';', ',', ')', ']', '}']);
// A line that starts with one of these goes on with the expression above it.
const GOES_ON: ReadonlySet<string> = new Set(
  (
    '. ?. ( [ + - * / % ? : && || ?? = == === != !== < > & | ^ += -= => ' +
    'in instanceof as satisfies'
  ).split(' '),
);
const NEEDS_MORE: ReadonlySet<string> = new Set(['new', 'await', 'typeof', 'void', 'delete']);

const canEnd = (token: Token | undefined): boolean =>
  token !== undefined &&
  (token.kind !== 'punct' || [')', ']', '}', '++', '--'].includes(token.text)) &&
  !NEEDS_MORE.has(token.text);

export const startsNewStatement = (shape: Shape, at: number): boolean => {
  const token = shape.tokens[at];
  if (!token?.isAfterNewline) return false;
  // The `>` of a type ends a line too, where a statement starts on the next.
  const isAfterType = shape.text(at - 1) === '>' && STATEMENTS.has(token.text);
  if (!isAfterType && !canEnd(shape.tokens[at - 1])) return false;
  return !GOES_ON.has(token.text) && !token.text.startsWith('`');
};

const angle = (text: string): number => {
  if (text === '<') return 1;
  return text === '>' ? -1 : 0;
};

const LOST = 'lost';

// A caller can end the expression earlier than the language does.
export type Cut = (shape: Shape, at: number) => boolean;

const isOverBefore = (shape: Shape, at: number, isCut: Cut | undefined): boolean =>
  startsNewStatement(shape, at) || (isCut?.(shape, at) ?? false);

type Place = {
  readonly from: number;
  readonly at: number;
  readonly level: number;
  readonly isCut: Cut | undefined;
};

// What the expression does at this token: goes on, ends before it, or cannot be told.
const stepAt = (shape: Shape, { from, at, level, isCut }: Place): 'on' | 'over' | typeof LOST => {
  if (at > from && isOverBefore(shape, at, isCut)) return 'over';
  const text = shape.text(at);
  // The comma of `new Map<string, number>()` is not where it ends.
  if (text === ',' && level > 0) return LOST;
  return at >= shape.tokens.length || STOPS.has(text) ? 'over' : 'on';
};

// The last token of the expression that starts at `from`.
export const expressionEnd = (shape: Shape, from: number, isCut?: Cut): number | null => {
  // An element has no bracket to jump over.
  if (shape.tokens[from]?.isElement) return null;
  const levels: number[] = [0];
  const visit = [from];
  for (const at of visit) {
    const level = levels.at(-1) ?? 0;
    const step = stepAt(shape, { from, at, level, isCut });
    if (step !== 'on') return step === LOST ? null : at - 1;
    levels.push(level + angle(shape.text(at)));
    visit.push(past(shape, at));
  }
  return null;
};

type Search = {
  readonly from: number;
  readonly isEnd: (text: string, before: string) => boolean;
};

const IN_TYPE: ReadonlySet<string> = new Set(
  ': < , | & ( [ => extends is keyof ? typeof'.split(' '),
);

export const opensBody = (text: string, before: string): boolean =>
  text === '{' && !IN_TYPE.has(before);

// No type goes on past one of these.
const NOT_IN_TYPE: ReadonlySet<string> = new Set(['', ';', ')', ']', '}', '=']);

// The first token that ends a type, jumping over what is in brackets.
export const afterType = (shape: Shape, { from, isEnd }: Search): number | null => {
  const visit = [from];
  for (const at of visit) {
    const text = shape.text(at);
    if (isEnd(text, shape.text(at - 1))) return at;
    if (NOT_IN_TYPE.has(text) || visit.length > MAX_HEAD) return null;
    visit.push(past(shape, at));
  }
  return null;
};

// From a `<` to the token after its `>`.
export const afterGenerics = (shape: Shape, from: number): number => {
  if (shape.text(from) !== '<') return from;
  const levels: number[] = [0];
  const head = shape.tokens.slice(from, from + MAX_HEAD);
  for (const [index, { text }] of head.entries()) {
    const level = (levels.at(-1) ?? 0) + angle(text);
    if (level === 0) return from + index + 1;
    levels.push(level);
  }
  return from;
};
