// The two cases in which a test fails because an export went missing, and not because it noticed.
import { exportsOf } from './exports';
import { undo, type Part } from './parts';
import { hasJsxIn, scan } from './scan';
import { shapeOf } from './shape';
import type { SourceFile } from './split';
import { linksOf } from './statements';
import type { Token } from './tokens';

export type Gone =
  { readonly kind: 'export-own' } | { readonly kind: 'export-other'; readonly path: string };

type Changed = Pick<SourceFile, 'path' | 'from' | 'base' | 'current'>;

type Removed = { readonly path: string; readonly base: string };

// A list that cannot be read counts as having lost an entry.
const isShorter = (
  before: ReadonlySet<string> | null,
  after: ReadonlySet<string> | null,
): boolean => !before || !after || [...before].some((entry) => !after.has(entry));

// The files whose list has lost an entry since the base. An old path counts as a deleted file.
const losersOf = (files: readonly Changed[], deleted: readonly Removed[]): readonly string[] => {
  const changed = files.filter(
    ({ path, base, current }) =>
      base !== '' && isShorter(exportsOf(path, base), exportsOf(path, current)),
  );
  const renamed = files.flatMap(({ from, base }) => (from === null ? [] : [{ path: from, base }]));
  const gone = [...deleted, ...renamed].filter(
    ({ path, base }) => exportsOf(path, base)?.size !== 0,
  );
  return [...changed, ...gone].map(({ path }) => path);
};

type Read = { readonly tokens: readonly Token[]; readonly links: ReturnType<typeof linksOf> };

const readOf = (path: string, source: string): Read | null => {
  const tokens = scan(source, hasJsxIn(path));
  return tokens ? { tokens, links: linksOf(shapeOf(tokens)) } : null;
};

// Whether undoing the part brings back a link, changes a line of one, or brings back a use of a
// name that one binds.
const bringsBackLink = (part: Part, undone: Read, current: Read | null): boolean => {
  const [start, end] = [part.start, part.start + part.replacement.length];
  const isTouched = undone.links.some(({ first, last }) => {
    const from = undone.tokens[first]?.start ?? 0;
    const to = undone.tokens[last]?.end ?? 0;
    return from < Math.max(end, start) && to > start;
  });
  const bound = new Set([...undone.links, ...(current?.links ?? [])].flatMap(({ binds }) => binds));
  const isUsed = undone.tokens.some(
    (token, at) =>
      token.start >= start &&
      token.end <= end &&
      undone.tokens[at - 1]?.text !== '.' &&
      bound.has(token.text),
  );
  return isTouched || isUsed;
};

export type Missing = (file: Changed, part: Part) => Gone | null;

export const missingIn = (files: readonly Changed[], deleted: readonly Removed[]): Missing => {
  const losers = losersOf(files, deleted);
  const now = new Map<string, Read | null>();
  const currentOf = ({ path, current }: Changed): Read | null => {
    if (!now.has(path)) now.set(path, readOf(path, current));
    return now.get(path) ?? null;
  };
  return (file, part) => {
    const text = undo(file.current, [part]);
    const { path } = file;
    if (isShorter(exportsOf(path, file.current), exportsOf(path, text))) {
      return { kind: 'export-own' };
    }
    const other = losers.find((loser) => loser !== path);
    const undone = other === undefined ? null : readOf(path, text);
    if (other === undefined || !undone) return null;
    return bringsBackLink(part, undone, currentOf(file))
      ? { kind: 'export-other', path: other }
      : null;
  };
};
