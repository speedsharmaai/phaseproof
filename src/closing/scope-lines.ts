// What `approve` signs from the `**Touches:**` and `**Used by:**` lines, or why it will not.
import { printable } from '../kernel';
import { cleanPath, globMatches, readerOf, SCOPE_LINES } from '../phase';
import type { Reader, ScopeLine, Touches } from '../phase';

// What a written path is now, or was in the commit the phase is compared with. `path` is the same
// one from the project folder.
export type Found = { readonly path: string; readonly kind: 'file' | 'folder' | 'missing' };

export type Disk = {
  readonly now: (written: string) => Found;
  readonly before: (path: string) => Found['kind'];
};

export type Signed = { readonly touches?: Touches; readonly usedBy?: readonly Reader[] };

export type PlanLines =
  | { readonly ok: true; readonly signed: Signed; readonly notes: readonly string[] }
  | { readonly ok: false; readonly reason: string };

type Refused = { readonly ok: false; readonly reason: string };

const refused = (reason: string): Refused => ({ ok: false, reason });

const unread = (name: string, line: ScopeLine): string | null => {
  if (line.isDropping) {
    return `part of the **${name}:** list in scope.md would not be read, because a blank line or a wrapped line cuts it off. Keep the bullets together, one line each, under a heading line with nothing after it`;
  }
  const isCut = (item: string): boolean => item.split('(').length !== item.split(')').length;
  return line.isInline && line.items.some(isCut)
    ? `**${name}:** in scope.md has a comma inside brackets on one line, which splits it there. Put each file in its own bullet, where a comma is safe`
    : null;
};

type Entry = { readonly value: string; readonly note: string | null };

const NOT_A_LIMIT =
  'Name the files and folders this phase may change, write any, or take the line out';

// A pattern and a path that is not there are signed as written, a folder with its slash.
const touched = (written: string, disk: Disk): Entry => {
  if (written.includes('*')) return { value: written, note: null };
  const { path, kind } = disk.now(written);
  const hasSlash = written.endsWith('/');
  if (kind !== 'missing') {
    return { value: kind === 'folder' ? `${path}/` : path, note: null };
  }
  const note = hasSlash
    ? null
    : `${printable(written)} does not exist yet, so it is read as one file. End it with a slash if it is a folder.`;
  return { value: written, note };
};

type Touched = Refused | { readonly ok: true; readonly touches: Touches; readonly notes: string[] };

const touchesFrom = (line: ScopeLine, disk: Disk): Touched => {
  const why = unread(SCOPE_LINES.touches, line);
  if (why !== null) return refused(why);
  const written = line.items.map(cleanPath).filter((path) => path && path.toLowerCase() !== 'none');
  if (written.length === 0) {
    return refused(
      `**Touches:** in scope.md is empty or says none, which would leave no file to change. ${NOT_A_LIMIT}`,
    );
  }
  if (written.some((path) => path === '.' || path.toLowerCase() === 'any')) {
    return written.length === 1 && written[0] !== '.'
      ? { ok: true, touches: 'any', notes: [] }
      : refused(`**Touches:** in scope.md mixes "any" or "." with other entries. ${NOT_A_LIMIT}`);
  }
  const entries = written.map((path) => touched(path, disk));
  const notes = entries.flatMap(({ note }) => note ?? []);
  return { ok: true, touches: entries.map(({ value }) => value), notes };
};

type Read = Refused | { readonly ok: true; readonly reader: Reader };

const covers = (touches: Touches | null, path: string): boolean =>
  touches === null || touches === 'any' || touches.some((pattern) => globMatches(pattern, path));

const EACH = 'Name each file on its own, as "path" or "path (the reason it can stay)"';

// Why this cannot be a dependent file, or null when it is one.
const notAFile = (written: string, kind: Found['kind']): string | null => {
  if (kind === 'folder' || written.endsWith('/')) return `which is a folder. ${EACH}`;
  return kind === 'missing'
    ? `which is not a file of this project, now or in the commit this phase is compared with. ${EACH}`
    : null;
};

type Named = { readonly touches: Touches | null; readonly disk: Disk };

const readerFrom = ({ path: written, reason }: Reader, { touches, disk }: Named): Read => {
  const named = `**Used by:** in scope.md names "${printable(written)}"`;
  if (written.includes('*')) return refused(`${named}, which is a pattern. ${EACH}`);
  const now = disk.now(written);
  const why = notAFile(written, now.kind === 'missing' ? disk.before(now.path) : now.kind);
  if (why !== null) return refused(`${named}, ${why}`);
  if (reason === null && !covers(touches, now.path)) {
    return refused(
      `${named}, which **Touches:** does not cover. Add it to **Touches:**, or give the reason it can stay as it is in brackets after it`,
    );
  }
  return { ok: true, reader: { path: now.path, reason } };
};

type Readers = Refused | { readonly ok: true; readonly usedBy: readonly Reader[] };

const readersFrom = (line: ScopeLine, named: Named): Readers => {
  const why = unread(SCOPE_LINES.usedBy, line);
  if (why !== null) return refused(why);
  const written = line.items.map(readerOf).filter(({ path }) => path);
  if (written.length === 0) {
    return refused(
      '**Used by:** in scope.md is empty. Name the files that depend on what this phase changes, or write none if you looked and found none',
    );
  }
  const read = written
    .filter(({ path }) => path.toLowerCase() !== 'none')
    .map((reader) => readerFrom(reader, named));
  const bad = read.find((each) => !each.ok);
  if (bad) return bad;
  return { ok: true, usedBy: read.flatMap((each) => (each.ok ? [each.reader] : [])) };
};

const readerWords = ({ path, reason }: Reader): string =>
  reason === null ? printable(path) : `${printable(path)} (${printable(reason)})`;

const touchesNote = (touches: Touches): string =>
  touches === 'any'
    ? 'Touches: any file may change.'
    : `Touches, the only code that may change besides tests: ${touches.map(printable).join(', ')}.`;

const usedByNote = (usedBy: readonly Reader[]): string =>
  usedBy.length
    ? `Used by, the files that depend on what changes: ${usedBy.map(readerWords).join(', ')}.`
    : 'Used by: none, no file was found to depend on what changes.';

export type Lines = { readonly touches: ScopeLine | null; readonly usedBy: ScopeLine | null };

// Nothing to sign and nothing to say for a line the scope does not have.
type Part = { readonly ok: true; readonly signed: Signed; readonly notes: readonly string[] };

const NO_LINE: Part = { ok: true, signed: {}, notes: [] };

const touchesPart = (line: ScopeLine | null, disk: Disk): Part | Refused => {
  if (line === null) return NO_LINE;
  const read = touchesFrom(line, disk);
  if (!read.ok) return read;
  const { touches, notes } = read;
  return { ok: true, signed: { touches }, notes: [touchesNote(touches), ...notes] };
};

const usedByPart = (line: ScopeLine | null, named: Named): Part | Refused => {
  if (line === null) return NO_LINE;
  const read = readersFrom(line, named);
  if (!read.ok) return read;
  const { usedBy } = read;
  return { ok: true, signed: { usedBy }, notes: [usedByNote(usedBy)] };
};

export const planLines = ({ touches, usedBy }: Lines, disk: Disk): PlanLines => {
  const limit = touchesPart(touches, disk);
  if (!limit.ok) return limit;
  const readers = usedByPart(usedBy, { touches: limit.signed.touches ?? null, disk });
  if (!readers.ok) return readers;
  const signed = { ...limit.signed, ...readers.signed };
  return { ok: true, signed, notes: [...limit.notes, ...readers.notes] };
};
