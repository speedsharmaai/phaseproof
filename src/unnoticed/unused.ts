// A part that only took lines out, where those lines are code that nothing uses.
import { declarationFrom, type Declaration } from './declared';
import { expressionEnd } from './ends';
import { shapeOf, type Shape } from './shape';
import type { Token } from './tokens';

// The declarations that make up these tokens exactly, or null when anything else is among them.
const declarations = (shape: Shape, first: number, last: number): readonly Declaration[] | null => {
  const found: Declaration[] = [];
  const visit = [first];
  for (const at of visit) {
    if (at > last) return found;
    const declaration = declarationFrom(shape, at);
    if (!declaration || declaration.last > last) return null;
    found.push(declaration);
    visit.push(declaration.last + 1);
  }
  return null;
};

// Every word, also those in strings and templates: a name can be looked up by one.
const wordsOf = (tokens: readonly Token[]): ReadonlySet<string> =>
  new Set(tokens.flatMap(({ text }) => text.match(/#?[\p{ID_Continue}$]+/gu) ?? []));

const exportsAt = (shape: Shape, at: number): boolean => {
  const text = shape.text(at);
  if (text === 'exports') return true;
  return text === 'export' && ['{', 'default', '='].includes(shape.text(at + 1));
};

// The names that any statement of the file hands out, or null when one of them cannot be read.
const exported = (tokens: readonly Token[]): ReadonlySet<string> | null => {
  const shape = shapeOf(tokens);
  const statements = tokens.flatMap((_, at) => {
    if (!exportsAt(shape, at)) return [];
    const from = shape.text(at + 1) === 'default' ? at + 2 : at + 1;
    const to = expressionEnd(shape, from);
    return [to === null ? null : tokens.slice(at, to + 1)];
  });
  if (statements.includes(null)) return null;
  return wordsOf(statements.flatMap((statement) => statement ?? []));
};

type Removal = {
  readonly base: readonly Token[];
  readonly current: readonly Token[];
  // The file with the part undone, and the offsets of what came back in it.
  readonly undone: readonly Token[];
  readonly start: number;
  readonly end: number;
};

export const bringsBackUnused = ({ base, current, undone, start, end }: Removal): boolean => {
  const first = undone.findIndex((token) => token.start >= start);
  const last = undone.findLastIndex((token) => token.end <= end);
  if (first < 0 || last < first) return false;
  const found = declarations(shapeOf(undone), first, last);
  const handedOut = found && exported(base);
  if (!found || !handedOut) return false;
  const used = wordsOf(current);
  return found.every(({ name }) => !used.has(name) && !handedOut.has(name));
};
