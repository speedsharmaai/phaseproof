// What a file exports, as a list of entries. Exported types are not on it.
import { commonEntries } from './commonjs';
import { nameEntry, starEntry, type Entries } from './entries';
import { shapeOf, type Shape } from './shape';
import { hasJsxIn, scan } from './scan';
import { statementEnd } from './statement-end';
import { valueEntries } from './values';

const TYPES: ReadonlySet<string> = new Set(['type', 'interface', 'declare']);
const BEFORE_NAME: ReadonlySet<string> = new Set(
  'async function * class abstract enum namespace module import const'.split(' '),
);

const unquoted = (text: string): string => text.replace(/^(["'])(.*)\1$/, '$2');

// `a, b as c` between the braces: the name each one goes out under.
const specifiers = (shape: Shape, open: number): Entries => {
  const inside = shape.tokens.slice(open + 1, shape.partner(open));
  const groups = inside.reduce<string[][]>(
    (found, { text }) => {
      if (text === ',') found.push([]);
      else found.at(-1)?.push(text);
      return found;
    },
    [[]],
  );
  return groups.flatMap((words) => {
    const isType = words[0] === 'type' && words.length > 1 && words[1] !== 'as';
    const name = words.at(-1);
    return name === undefined || isType ? [] : [nameEntry(unquoted(name))];
  });
};

const everything = (shape: Shape, star: number): Entries => {
  if (shape.text(star + 1) === 'as') return [nameEntry(unquoted(shape.text(star + 2)))];
  return [starEntry(unquoted(shape.text(star + 2)))];
};

const isDeclarator = (shape: Shape, at: number): boolean =>
  shape.text(at - 1) === ',' && ['=', ':'].includes(shape.text(at + 1));

// `const a = 1, b = 2` and `const { a, b: c } = x`.
const declared = (shape: Shape, keyword: number): Entries => {
  const first = keyword + 1;
  const end = statementEnd(shape, first);
  const isPattern = ['{', '['].includes(shape.text(first));
  const inPattern = isPattern ? shape.tokens.slice(first, shape.partner(first)) : [];
  const names = inPattern.filter(
    ({ kind }, at) => kind === 'word' && shape.text(first + at + 1) !== ':',
  );
  const rest = shape.tokens
    .slice(first, end + 1)
    .filter((_, at) => shape.parent(first + at) === -1 && isDeclarator(shape, first + at));
  const own = isPattern ? names : [shape.tokens[first]];
  return [...own, ...rest].flatMap((token) => (token ? [nameEntry(token.text)] : []));
};

// `function f`, `async function* f`, `abstract class C`, `const enum E`, `import A = N.a`.
const namedAfter = (shape: Shape, at: number): Entries => {
  const skipped = Array.from({ length: 4 }).reduce<number>(
    (next) => (BEFORE_NAME.has(shape.text(next)) ? next + 1 : next),
    at,
  );
  return shape.tokens[skipped]?.kind === 'word' ? [nameEntry(shape.text(skipped))] : [];
};

const AFTER_EXPORT: ReadonlyMap<string, (shape: Shape, at: number) => Entries> = new Map([
  ['default', () => [nameEntry('default')]],
  ['*', everything],
  ['{', specifiers],
  ['=', (shape: Shape, at: number) => valueEntries(shape, at + 1)],
  ['let', declared],
  ['var', declared],
  [
    'const',
    (shape: Shape, at: number) =>
      shape.text(at + 1) === 'enum' ? namedAfter(shape, at) : declared(shape, at),
  ],
]);

const exportAt = (shape: Shape, at: number): Entries => {
  const next = shape.text(at + 1);
  if (TYPES.has(next)) return [];
  const read = AFTER_EXPORT.get(next);
  return read ? read(shape, at + 1) : namedAfter(shape, at + 1);
};

const isExport = (shape: Shape, at: number): boolean =>
  shape.text(at) === 'export' && shape.parent(at) === -1 && shape.text(at - 1) !== '.';

// Null where the file cannot be read.
export const exportsOf = (path: string, source: string): ReadonlySet<string> | null => {
  const tokens = scan(source, hasJsxIn(path));
  if (!tokens) return null;
  const shape = shapeOf(tokens);
  const modules = tokens.flatMap((_, at) => (isExport(shape, at) ? exportAt(shape, at) : []));
  return new Set([...modules, ...commonEntries(shape)]);
};
