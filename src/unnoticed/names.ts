// The names whose declarations a change adds or removes. A part that is undone alone can leave a
// use of one without its declaration.
import { givenAt, methodAt } from './members';
import { undo } from './parts';
import { hasJsxIn, scan } from './scan';
import { shapeOf, type Shape } from './shape';
import type { SourceFile } from './split';
import { linksOf } from './statements';

const KEYWORDS: ReadonlySet<string> = new Set(['const', 'let', 'var', 'function', 'class']);

// The names that a pattern such as `{ a, b: c }` declares, and some of its keys with them.
const patterned = (shape: Shape, open: number): readonly string[] =>
  shape.tokens
    .slice(open + 1, shape.partner(open))
    .filter(({ kind }) => kind === 'word')
    .map(({ text }) => text);

const afterKeyword = (shape: Shape, at: number): readonly string[] => {
  const next = shape.text(at) === 'function' && shape.text(at + 1) === '*' ? at + 2 : at + 1;
  if (['{', '['].includes(shape.text(next))) return patterned(shape, next);
  return shape.tokens[next]?.kind === 'word' ? [shape.text(next)] : [];
};

// A property of an object, and one that is set from outside, can hold a function too.
const isProperty = (shape: Shape, at: number): boolean => {
  const around = shape.parent(at);
  const isKey = shape.text(at + 1) === ':' && around >= 0 && shape.brace(around) === 'object';
  return isKey || (shape.text(at - 1) === '.' && shape.text(at + 1) === '=');
};

const declaredAt = (shape: Shape, at: number): readonly string[] => {
  if (KEYWORDS.has(shape.text(at))) return afterKeyword(shape, at);
  const member = methodAt(shape, at) ?? givenAt(shape, at);
  if (member) return [shape.text(member.name)];
  return isProperty(shape, at) ? [shape.text(at)] : [];
};

// How often each name is declared. Every word counts where the file cannot be read.
const declarations = (path: string, source: string): ReadonlyMap<string, number> => {
  const tokens = scan(source, hasJsxIn(path));
  const shape = tokens && shapeOf(tokens);
  const names = shape
    ? [
        ...shape.tokens.flatMap((_, at) => declaredAt(shape, at)),
        ...linksOf(shape).flatMap(({ binds }) => binds),
      ]
    : (source.match(/[\p{ID_Continue}$]+/gu) ?? []);
  return names.reduce(
    (found, name) => found.set(name, (found.get(name) ?? 0) + 1),
    new Map<string, number>(),
  );
};

const differing = (
  left: ReadonlyMap<string, number>,
  right: ReadonlyMap<string, number>,
): readonly string[] =>
  [...new Set([...left.keys(), ...right.keys()])].filter(
    (name) => left.get(name) !== right.get(name),
  );

type Changed = Pick<SourceFile, 'path' | 'base' | 'current' | 'parts' | 'leftOut'>;

const inFile = ({ path, base, current, parts, leftOut }: Changed): readonly string[] => {
  const now = declarations(path, current);
  const undone = [...parts, ...leftOut].flatMap((part) =>
    differing(now, declarations(path, undo(current, [part]))),
  );
  return [...differing(now, declarations(path, base)), ...undone];
};

export const changedNames = (
  files: readonly Changed[],
  deleted: readonly { readonly path: string; readonly base: string }[],
): ReadonlySet<string> =>
  new Set([
    ...files.flatMap(inFile),
    ...deleted.flatMap(({ path, base }) => [...declarations(path, base).keys()]),
  ]);
