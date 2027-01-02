// What a file writes to `exports` and `module.exports`.
import { wordEntries, formEntry, nameEntry, type Entries } from './entries';
import { statementEnd } from './statement-end';
import { valueEntries } from './values';
import type { Shape } from './shape';

const COMPOUND: ReadonlySet<string> = new Set(['||', '??', '&&']);

const isAssignedAt = (shape: Shape, at: number): boolean =>
  ['=', '+=', '-='].includes(shape.text(at)) ||
  (COMPOUND.has(shape.text(at)) && shape.text(at + 1) === '=');

const unquoted = (text: string): string | null =>
  /^(["'`])[^$]*\1$/.test(text) ? text.slice(1, -1) : null;

type Member = { readonly name: string | null; readonly after: number };

// `.a` or `['a']` after `at`. A null name is one that only running the code can tell.
export const memberAfter = (shape: Shape, at: number): Member | null => {
  if (shape.text(at + 1) === '.') return { name: shape.text(at + 2), after: at + 3 };
  if (shape.text(at + 1) !== '[') return null;
  const close = shape.partner(at + 1);
  const name = close === at + 3 ? unquoted(shape.text(at + 2)) : null;
  return { name, after: close + 1 };
};

const statementWords = (shape: Shape, at: number): Entries => {
  const from = shape.text(at - 2) === 'module' ? at - 2 : at;
  const opener = shape.parent(from);
  const first = shape.text(opener) === '(' ? opener : from;
  const last = shape.text(opener) === '(' ? shape.partner(opener) : statementEnd(shape, from);
  return [formEntry('other'), ...wordEntries(shape.tokens.slice(first, last + 1))];
};

// `Object.assign(exports, ...)` and the like.
const isPassedOn = (shape: Shape, first: number, last: number): boolean =>
  ['(', ','].includes(shape.text(first - 1)) && [')', ','].includes(shape.text(last + 1));

const propertyWrite = (shape: Shape, at: number, member: Member): Entries => {
  if (member.name === null) return statementWords(shape, at);
  return isAssignedAt(shape, member.after) ? [formEntry('object'), nameEntry(member.name)] : [];
};

const isModuleExports = (shape: Shape, at: number): boolean =>
  shape.text(at - 1) === '.' && shape.text(at - 2) === 'module' && shape.text(at - 3) !== '.';

const writeAt = (shape: Shape, at: number): Entries => {
  const isWhole = isModuleExports(shape, at);
  if (!isWhole && shape.text(at - 1) === '.') return [];
  const member = memberAfter(shape, at);
  if (member) return propertyWrite(shape, at, member);
  if (isPassedOn(shape, isWhole ? at - 2 : at, at)) return statementWords(shape, at);
  return isWhole && shape.text(at + 1) === '=' ? valueEntries(shape, at + 2) : [];
};

export const commonEntries = (shape: Shape): Entries =>
  shape.tokens.flatMap(({ kind, text }, at) =>
    kind === 'word' && text === 'exports' ? writeAt(shape, at) : [],
  );
