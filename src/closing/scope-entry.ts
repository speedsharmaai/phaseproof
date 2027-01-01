// What the two scope lines share when `approve` reads them.
import { printable } from '../kernel';
import { readerOf, type ScopeLine } from '../phase';

// What a written path leads to now, or led to in the commit the phase is compared with. `path` is
// the one a write would really reach, from the project folder.
export type Found = {
  readonly path: string;
  readonly kind: 'file' | 'folder' | 'missing' | 'root' | 'outside';
};

export type Disk = {
  readonly now: (written: string) => Found;
  readonly before: (path: string) => Found['kind'];
};

export type Refused = { readonly ok: false; readonly reason: string };

export const refused = (reason: string): Refused => ({ ok: false, reason });

export const outside = (name: string, written: string): Refused =>
  refused(
    `**${name}:** in scope.md names "${printable(written)}", which is outside this project. A phase can only name files of its own project`,
  );

export const openBrackets = (text: string): number =>
  text.split('(').length - text.split(')').length;

export const unread = (name: string, line: ScopeLine): string | null => {
  if (line.isDropping) {
    return `part of the **${name}:** list in scope.md would not be read, because a blank line or a wrapped line cuts it off. Keep the bullets together, one line each, under a heading line with nothing after it`;
  }
  if (!line.isInline || line.items.every((item) => openBrackets(item) === 0)) return null;
  return openBrackets(line.items.join()) === 0
    ? `**${name}:** in scope.md has a comma inside brackets on one line, which splits it there. Put each file in its own bullet, where a comma is safe`
    : `**${name}:** in scope.md has a bracket that is not closed. Close it, or take it out`;
};

// A bracket that closes before it opens, with a comma after it, belongs to an entry written
// further left.
const isRunTogether = (reason: string): boolean =>
  [...reason.matchAll(/\(|\)(\s*,)?/g)].reduce(
    (state, [bracket, comma]) => {
      if (bracket === '(') return { ...state, depth: state.depth + 1 };
      if (state.depth > 0) return { ...state, depth: state.depth - 1 };
      return { ...state, isTwo: state.isTwo || comma !== undefined };
    },
    { depth: 0, isTwo: false },
  ).isTwo;

const isThere = (disk: Disk, path: string): boolean => {
  const now = disk.now(path);
  const kind = now.kind === 'missing' ? disk.before(now.path) : now.kind;
  return kind === 'file' || kind === 'folder';
};

// Several paths in one bullet would be signed as one name that no file has.
export const joined = (name: string, items: readonly string[], disk: Disk): Refused | null => {
  const found = items.find((item) => {
    const { path, reason } = readerOf(item);
    if (reason !== null && isRunTogether(reason)) return true;
    return path.includes(',') && !isThere(disk, path);
  });
  return found === undefined
    ? null
    : refused(
        `**${name}:** in scope.md has several paths in one bullet, "${printable(found)}". To name each one, give each its own bullet`,
      );
};
