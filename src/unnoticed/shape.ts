// How the tokens nest: which bracket closes which, what is around each one, and what a brace opens.
import type { Token } from './tokens';
import { mayBeObject, typeBraces, type Nesting } from './types';
import { MAX_HEAD } from './words';

export type Brace = 'class' | 'type' | 'object' | 'block';

export type Shape = {
  readonly tokens: readonly Token[];
  readonly text: (at: number) => string;
  // The other bracket of a pair.
  readonly partner: (at: number) => number;
  // The bracket around a token, or -1 at the top.
  readonly parent: (at: number) => number;
  readonly brace: (at: number) => Brace;
  // The braces of the classes that extend another.
  readonly isDerived: (at: number) => boolean;
};

const OPENERS: ReadonlySet<string> = new Set(['(', '[', '{']);
const CLOSERS: ReadonlySet<string> = new Set([')', ']', '}']);
type Pairs = { readonly partners: Map<number, number>; readonly parents: readonly number[] };

// The token after this one, or after the bracket it opens.
export const past = (shape: Pick<Shape, 'text' | 'partner'>, at: number): number =>
  OPENERS.has(shape.text(at)) ? shape.partner(at) + 1 : at + 1;

const pairsOf = (tokens: readonly Token[]): Pairs => {
  const partners = new Map<number, number>();
  const open: number[] = [];
  const parents = tokens.map(({ kind, text }, at) => {
    const isPunct = kind === 'punct';
    if (isPunct && CLOSERS.has(text)) {
      const opener = open.pop() ?? -1;
      partners.set(opener, at);
      partners.set(at, opener);
    }
    const parent = open.at(-1) ?? -1;
    if (isPunct && OPENERS.has(text)) open.push(at);
    return parent;
  });
  return { partners, parents };
};

const angles = (text: string): number => {
  if (text === '<') return 1;
  return text === '>' ? -1 : 0;
};

const mayBeClass = (token: Token | undefined): boolean =>
  token?.kind === 'word' || token?.text === '{' || token?.text === '<';

type Open = { readonly level: number; readonly isExtending: boolean };

// What a token of a class head says: where its body is, or how deep the angle brackets are.
const inHead = (text: string, { level, isExtending }: Open): Open => ({
  level: level + angles(text),
  isExtending: isExtending || (level <= 0 && text === 'extends'),
});

// The `{` after `class`, outside the angle brackets and parentheses of its head.
const classHead = (
  { tokens, parents }: Nesting,
  from: number,
): readonly [at: number, isDerived: boolean] | null => {
  if (!mayBeClass(tokens[from + 1])) return null;
  const opens: Open[] = [{ level: 0, isExtending: false }];
  for (const [index, { text }] of tokens.slice(from + 1, from + MAX_HEAD).entries()) {
    const at = from + 1 + index;
    if (parents[at] !== parents[from]) continue;
    const open = opens.at(-1) ?? { level: 0, isExtending: false };
    if (open.level <= 0 && text === '{') {
      return [at, open.isExtending];
    }
    opens.push(inHead(text, open));
  }
  return null;
};

// The braces of the classes, each with whether its class extends another.
const classesOf = (nesting: Nesting): ReadonlyMap<number, boolean> =>
  new Map(
    nesting.tokens.flatMap(({ text }, at) => {
      const head = text === 'class' ? classHead(nesting, at) : null;
      return head ? [head] : [];
    }),
  );

export const shapeOf = (tokens: readonly Token[]): Shape => {
  const pairs = pairsOf(tokens);
  const nesting = { tokens, ...pairs };
  const classes = classesOf(nesting);
  const types = typeBraces(nesting);
  const text = (at: number): string => tokens[at]?.text ?? '';
  const brace = (at: number): Brace => {
    if (classes.has(at)) return 'class';
    if (types.has(at)) return 'type';
    return mayBeObject(nesting, at) ? 'object' : 'block';
  };
  return {
    tokens,
    text,
    partner: (at) => pairs.partners.get(at) ?? -1,
    parent: (at) => pairs.parents[at] ?? -1,
    brace,
    isDerived: (at) => classes.get(at) ?? false,
  };
};
