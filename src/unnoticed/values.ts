// What one value that is given to `module.exports` puts on the list.
import { bodyOfValue } from './bodies';
import { formEntry, nameEntry, starEntry, wordEntries, type Entries } from './entries';
import { objectEntries } from './object-keys';
import { statementEnd } from './statement-end';
import type { Shape } from './shape';

// A name that is given another name is followed no further than this.
const MAX_NAMES = 5;

type Value = { readonly from: number; readonly to: number; readonly depth: number };

const LITERAL = /^(?:["'`\d/]|(?:true|false|null|undefined)$)/;

const isLiteral = (shape: Shape, { from, to }: Value): boolean => {
  const start = ['-', '!'].includes(shape.text(from)) ? from + 1 : from;
  return start === to && LITERAL.test(shape.text(start));
};

const isFunctionOrClass = (shape: Shape, { from }: Value): boolean =>
  shape.text(from) === 'class' || bodyOfValue(shape, from) !== null;

// `a.b`, `a['b']` and `require(x).b`: one property of something.
const isProperty = (shape: Shape, { from, to }: Value): boolean => {
  const head = shape.text(from) === 'require' ? shape.partner(from + 1) + 1 : from + 1;
  const isNamed = shape.text(to - 1) === '.' || shape.text(to) === ']';
  const chain = shape.tokens.slice(head, to + 1);
  return isNamed && head <= to && chain.every(({ text }) => !['(', '=', '+'].includes(text));
};

const requiredPath = (shape: Shape, { from, to }: Value): string | null => {
  const isCall = shape.text(from) === 'require' && shape.text(from + 1) === '(';
  return isCall && shape.partner(from + 1) === to ? shape.text(from + 2).slice(1, -1) : null;
};

const other = (shape: Shape, { from, to }: Value): Entries => [
  formEntry('other'),
  ...wordEntries(shape.tokens.slice(from, to + 1)),
];

// `api.a = 1` and `Object.assign(api, ...)` fill the object that is given away under its name.
const filled = (shape: Shape, name: string): Entries =>
  shape.tokens.flatMap(({ text }, at) => {
    if (text !== name || shape.text(at - 1) === '.') return [];
    if (shape.text(at - 1) === '(' && shape.text(at - 3) === '.') {
      const open = at - 1;
      return other(shape, { from: open, to: shape.partner(open), depth: 0 });
    }
    const isWrite = shape.text(at + 1) === '.' && shape.text(at + 3) === '=';
    return isWrite ? [formEntry('object'), nameEntry(shape.text(at + 2))] : [];
  });

const declarationOf = (shape: Shape, name: string): number =>
  shape.tokens.findIndex(
    ({ text }, at) =>
      text === name && ['const', 'let', 'var', 'function', 'class'].includes(shape.text(at - 1)),
  );

// What the same file declares the name as.
const namedEntries = (shape: Shape, value: Value): Entries => {
  const name = shape.text(value.from);
  const at = declarationOf(shape, name);
  const isFunction = ['function', 'class'].includes(shape.text(at - 1));
  if (at >= 0 && isFunction) return [formEntry('value'), ...filled(shape, name)];
  const equals = shape.text(at + 1) === '=' ? at + 2 : -1;
  if (at < 0 || equals < 0 || value.depth >= MAX_NAMES) return other(shape, value);
  const declared = valueEntries(shape, equals, value.depth + 1);
  return [...declared, ...filled(shape, name)];
};

// `module.exports = exports = x` gives `x` to both.
const pastChain = (shape: Shape, from: number): number =>
  Array.from({ length: MAX_NAMES }).reduce<number>((at) => {
    const name = shape.text(at) === 'module' && shape.text(at + 1) === '.' ? at + 2 : at;
    const isChain = shape.text(name) === 'exports' && shape.text(name + 1) === '=';
    return isChain ? name + 2 : at;
  }, from);

const READERS: readonly (readonly [
  (shape: Shape, value: Value) => boolean,
  (shape: Shape, value: Value) => Entries,
])[] = [
  [
    (shape, { from, to }) => shape.text(from) === '{' && shape.partner(from) === to,
    (shape, { from }) => objectEntries(shape, from),
  ],
  [
    (shape, value) => requiredPath(shape, value) !== null,
    (shape, value) => [starEntry(requiredPath(shape, value) ?? '')],
  ],
  [isLiteral, () => [formEntry('value')]],
  [isFunctionOrClass, () => [formEntry('value')]],
  [isProperty, () => [formEntry('value')]],
  [
    (shape, { from, to }) => from === to && shape.tokens[from]?.kind === 'word',
    (shape, value) => namedEntries(shape, value),
  ],
];

export const valueEntries = (shape: Shape, start: number, depth = 0): Entries => {
  const from = pastChain(shape, start);
  const value = { from, to: statementEnd(shape, from), depth };
  const reader = READERS.find(([is]) => is(shape, value));
  return reader ? reader[1](shape, value) : other(shape, value);
};
