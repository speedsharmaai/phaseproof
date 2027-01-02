// A change that only touches `import` statements and leaves every name as the export it was.
import { MAX_HEAD } from './words';
import { signature } from './same';
import { shapeOf, type Shape } from './shape';
import type { Token } from './tokens';

type Binding = { readonly local: string; readonly from: string };

type Statement = {
  // The first and the last token of it.
  readonly first: number;
  readonly last: number;
  readonly bindings: readonly Binding[];
  // What it runs without taking a name from it.
  readonly runs: string | null;
};

const unquoted = (text: string): string => text.slice(1, -1);

// `a`, `a as b` and `default as a`, between the braces.
const named = (inside: readonly Token[]): readonly (readonly [string, string])[] => {
  const groups = inside.reduce<string[][]>(
    (found, { text }) => {
      if (text === ',') found.push([]);
      else found.at(-1)?.push(text);
      return found;
    },
    [[]],
  );
  return groups.flatMap((words): readonly (readonly [string, string])[] => {
    const isType = words[0] === 'type' && words.length > 1 && words[1] !== 'as';
    const [source = '', , local] = words;
    return source === '' || isType ? [] : [[local ?? source, bareName(source)]];
  });
};

const bareName = (name: string): string => (/^["']/.test(name) ? unquoted(name) : name);

// The names an import binds, each with the export it takes.
const clause = (shape: Shape, first: number, end: number): readonly (readonly string[])[] => {
  const tokens = shape.tokens.slice(first + 1, end);
  const open = tokens.findIndex(({ text }) => text === '{');
  const inside =
    open < 0 ? [] : tokens.slice(open + 1, shape.partner(first + 1 + open) - first - 1);
  const head = open < 0 ? tokens : tokens.slice(0, open);
  const star = head.findIndex(({ text }) => text === '*');
  const namespace = star < 0 ? [] : [[head[star + 2]?.text ?? '', '*']];
  const alone = head[0]?.kind === 'word' ? [[head[0].text, 'default']] : [];
  return [...alone, ...namespace, ...named(inside)];
};

export const isImportStatement = (shape: Shape, at: number): boolean =>
  shape.text(at) === 'import' &&
  shape.parent(at) === -1 &&
  !['(', '.'].includes(shape.text(at + 1)) &&
  shape.text(at - 1) !== '.';

// The token that names the file, or -1 where this is no import statement.
const sourceOf = (shape: Shape, first: number): number => {
  const head = shape.tokens.slice(first + 1, first + MAX_HEAD);
  const found = head.findIndex(({ kind }, at) => kind === 'text' && head[at - 1]?.text !== '{');
  const isOther = head.slice(0, found).some(({ text }) => text === '=' || text === ';');
  return found < 0 || isOther ? -1 : first + 1 + found;
};

// `import type X from`, and not a default import that is called `type`.
const isTypeOnly = (shape: Shape, first: number): boolean =>
  shape.text(first + 1) === 'type' && !['from', ','].includes(shape.text(first + 2));

const bindingsOf = (shape: Shape, first: number, source: number): readonly Binding[] => {
  const hasNames = source > first + 1 && !isTypeOnly(shape, first);
  const bound = hasNames ? clause(shape, first, source - 1) : [];
  return bound.map(([local = '', taken = '']) => ({ local, from: taken }));
};

// Up to the name of the file, the attributes after it and a semicolon.
export const statementAt = (shape: Shape, first: number): Statement | null => {
  const source = sourceOf(shape, first);
  if (source < 0) return null;
  const hasWith = ['with', 'assert'].includes(shape.text(source + 1));
  const end = hasWith ? shape.partner(source + 2) : source;
  const last = shape.text(end + 1) === ';' ? end + 1 : end;
  const attributes = signature(shape.tokens.slice(source + 1, end + 1));
  const from = `${unquoted(shape.text(source))}\u0000${attributes}`;
  const bindings = bindingsOf(shape, first, source).map((binding) => ({
    local: binding.local,
    from: `${from}\u0000${binding.from}`,
  }));
  const isBare = bindings.length === 0 && !isTypeOnly(shape, first);
  return { first, last, bindings, runs: isBare ? from : null };
};

type Imports = {
  readonly rest: string;
  readonly names: ReadonlyMap<string, string>;
  readonly runs: string;
};

const importsOf = (tokens: readonly Token[]): Imports => {
  const shape = shapeOf(tokens);
  const statements = tokens.flatMap((_, at): readonly Statement[] => {
    const statement = isImportStatement(shape, at) ? statementAt(shape, at) : null;
    return statement ? [statement] : [];
  });
  const inside = new Set(
    statements.flatMap(({ first, last }) =>
      Array.from({ length: last - first + 1 }, (_, index) => first + index),
    ),
  );
  const bindings = statements.flatMap((statement) => statement.bindings);
  return {
    rest: signature(tokens.filter((_, at) => !inside.has(at))),
    names: new Map(bindings.map(({ local, from }) => [local, from])),
    runs: statements.flatMap(({ runs }) => (runs === null ? [] : [runs])).join('\u0001'),
  };
};

export const changesImportsOnly = (
  current: readonly Token[],
  undone: readonly Token[],
): boolean => {
  const now = importsOf(current);
  const before = importsOf(undone);
  if (now.rest !== before.rest || now.runs !== before.runs) return false;
  return [...now.names].every(([local, from]) => (before.names.get(local) ?? from) === from);
};
