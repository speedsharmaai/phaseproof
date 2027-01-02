// The words, marks and literals of a JavaScript or TypeScript file. Comments and spaces are gone.
export type Kind = 'word' | 'punct' | 'text' | 'jsx';

export type Token = {
  readonly kind: Kind;
  readonly text: string;
  readonly start: number;
  readonly end: number;
  // A `/` or a `<` after it starts a regular expression or an element, and does not compare.
  readonly opensValue: boolean;
  readonly isAfterNewline: boolean;
  readonly isElement: boolean;
};

export type Atom = { readonly text: string; readonly start: number; readonly end: number };

// `/`, `*` and quotes stay alone, so that a comment can start or end anywhere. An escape is one
// atom, so that no mode has to look for it.
const ATOM = new RegExp(
  [
    '^\\ufeff?#![^\\r\\n]*',
    '\\r\\n|\\n|\\r',
    '[^\\S\\r\\n]+',
    '\\\\[^\\r\\n]',
    '\\d(?:[eE][+-](?=\\d)|[\\w.])*',
    '#?[\\p{ID_Continue}$\\u200c\\u200d]+',
    '\\.\\.\\.|\\?\\.|===|!==|==|!=|=>|&&|\\|\\||\\?\\?|\\+\\+|--|\\+=|-=',
    '[^]',
  ].join('|'),
  'gu',
);

export const atomsOf = (source: string): readonly Atom[] =>
  [...source.matchAll(ATOM)].map((found) => ({
    text: found[0],
    start: found.index,
    end: found.index + found[0].length,
  }));

export const isNewline = (atom: string): boolean => atom === '\n' || atom.startsWith('\r');

export const isSpace = (atom: string): boolean => atom.trim() === '';

export const isWordText = (text: string): boolean => /^[#\p{ID_Continue}$]/u.test(text);

const BEFORE_VALUE: ReadonlySet<string> = new Set(
  (
    'return typeof instanceof in of new delete void throw case else do yield await ' +
    'extends default'
  ).split(' '),
);

export const opensValueAfter = (last: Token | undefined): boolean => last?.opensValue ?? true;

export const wordOpensValue = (word: string, last: Token | undefined): boolean =>
  BEFORE_VALUE.has(word) && last?.text !== '.' && last?.text !== '?.';
