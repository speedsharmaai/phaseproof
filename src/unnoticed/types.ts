// The braces that hold the members of a type. Nothing in them is code.
import { MAX_HEAD, STATEMENTS } from './words';
import type { Token } from './tokens';

export type Nesting = {
  readonly tokens: readonly Token[];
  readonly parents: readonly number[];
  readonly partners: ReadonlyMap<number, number>;
};

// A longer alias than this is not read to its end.
const MAX_ALIAS = 2000;

const BEFORE_OBJECT: ReadonlySet<string> = new Set(
  '= ( [ , : ? || && ?? ... return default'.split(' '),
);

export const mayBeObject = ({ tokens }: Nesting, at: number): boolean =>
  BEFORE_OBJECT.has(tokens[at - 1]?.text ?? '');

const textAt = ({ tokens }: Nesting, at: number): string => tokens[at]?.text ?? '';

const angles = (text: string): number => {
  if (text === '<') return 1;
  return text === '>' ? -1 : 0;
};

// The first of `marks` outside the angle brackets that follow the name.
const markAfter = ({ tokens }: Nesting, from: number, marks: readonly string[]): number => {
  const levels: number[] = [0];
  for (const [index, { text }] of tokens.slice(from, from + MAX_HEAD).entries()) {
    const level = levels.at(-1) ?? 0;
    if (level <= 0 && marks.includes(text)) return from + index;
    levels.push(level + angles(text));
  }
  return -1;
};

const isStatementStart = (token: Token | undefined): boolean =>
  token?.text === ';' || Boolean(token?.isAfterNewline && STATEMENTS.has(token.text));

// Every brace of `type Name = ...`, up to where the next statement starts.
const ofAlias = (nesting: Nesting, keyword: number): readonly number[] => {
  const equals = markAfter(nesting, keyword + 2, ['=', ';']);
  if (nesting.tokens[equals]?.text !== '=') return [];
  const rest = nesting.tokens.slice(equals + 1, equals + MAX_ALIAS);
  const end = rest.findIndex(
    (token, index) =>
      nesting.parents[equals + 1 + index] === nesting.parents[keyword] && isStatementStart(token),
  );
  return rest
    .slice(0, end < 0 ? rest.length : end)
    .flatMap(({ text }, index) => (text === '{' ? [equals + 1 + index] : []));
};

const ofInterface = (nesting: Nesting, keyword: number): readonly number[] => {
  const brace = markAfter(nesting, keyword + 2, ['{', ';']);
  return nesting.tokens[brace]?.text === '{' ? [brace] : [];
};

const READERS: ReadonlyMap<string, (nesting: Nesting, at: number) => readonly number[]> = new Map([
  ['type', ofAlias],
  ['interface', ofInterface],
]);

const ofKeyword = (nesting: Nesting, at: number): readonly number[] => {
  const read = READERS.get(textAt(nesting, at));
  return read && nesting.tokens[at + 1]?.kind === 'word' ? read(nesting, at) : [];
};

const OPENERS: ReadonlySet<string> = new Set(['(', '[', '{']);
const DECLARES: ReadonlySet<string> = new Set(['const', 'let', 'var']);

// `}: {` after a pattern, among the parameters or in a declaration.
const afterPattern = (nesting: Nesting, closer: number, isInParentheses: boolean): boolean => {
  const opener = nesting.partners.get(closer) ?? 0;
  return isInParentheses || DECLARES.has(textAt(nesting, opener - 1));
};

// Among the parameters, after a name or a pattern.
const isParameter = (nesting: Nesting, at: number): boolean => {
  const [before, named] = [textAt(nesting, at - 3), textAt(nesting, at - 2)];
  const isInParentheses = textAt(nesting, nesting.parents[at] ?? -1) === '(';
  if (named === '}' || named === ']') return afterPattern(nesting, at - 2, isInParentheses);
  return isInParentheses && (before === '(' || before === ',');
};

// `{` after the `:` of a variable, a parameter, a pattern or something optional.
const isAnnotation = (nesting: Nesting, at: number): boolean => {
  if (textAt(nesting, at - 1) !== ':') return false;
  const isNamed = textAt(nesting, at - 2) === '?' || DECLARES.has(textAt(nesting, at - 3));
  return isNamed || isParameter(nesting, at);
};

// No object has a `;` of its own.
const withSemicolon = (nesting: Nesting): ReadonlySet<number> =>
  new Set(
    nesting.parents.filter(
      (parent, at) => nesting.tokens[at]?.text === ';' && mayBeObject(nesting, parent),
    ),
  );

export const typeBraces = (nesting: Nesting): ReadonlySet<number> => {
  const named = new Set(nesting.tokens.flatMap((_, at) => ofKeyword(nesting, at)));
  const split = withSemicolon(nesting);
  const found = new Set<number>();
  // In order, so that what is around a brace is known before the brace is asked about.
  for (const [at, { text }] of nesting.tokens.entries()) {
    if (!OPENERS.has(text)) continue;
    const isOwn = named.has(at) || split.has(at) || isAnnotation(nesting, at);
    if (isOwn || found.has(nesting.parents[at] ?? -1)) found.add(at);
  }
  return found;
};
