// What `approve` signs from the `**Used by:**` line.
import { printable } from '../kernel';
import { globMatches, readerOf, SCOPE_LINES } from '../phase';
import type { Reader, ScopeLine, Touches } from '../phase';
import { joined, openBrackets, outside, refused, unread } from './scope-entry';
import type { Disk, Found, Refused } from './scope-entry';

type Read = Refused | { readonly ok: true; readonly reader: Reader };

const covers = (touches: Touches | null, path: string): boolean =>
  touches === null || touches === 'any' || touches.some((pattern) => globMatches(pattern, path));

const EACH = 'Name each file on its own, as "path" or "path (the reason it can stay)"';

// Why this cannot be a dependent file, or null when it is one.
const notAFile = (written: string, kind: Found['kind']): string | null => {
  if (kind === 'folder' || kind === 'root' || written.endsWith('/')) {
    return `which is a folder. ${EACH}`;
  }
  if (kind !== 'missing') return null;
  return openBrackets(written) === 0
    ? `which is not a file of this project, now or in the commit this phase is compared with. ${EACH}`
    : 'where a bracket is not closed. Close it, or take it out';
};

export type Named = { readonly touches: Touches | null; readonly disk: Disk };

const readerFrom = ({ path: written, reason }: Reader, { touches, disk }: Named): Read => {
  const named = `**Used by:** in scope.md names "${printable(written)}"`;
  if (written.includes('*')) return refused(`${named}, which is a pattern. ${EACH}`);
  const now = disk.now(written);
  if (now.kind === 'outside') return outside(SCOPE_LINES.usedBy, written);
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

export const readersFrom = (line: ScopeLine, named: Named): Readers => {
  const why = unread(SCOPE_LINES.usedBy, line);
  if (why !== null) return refused(why);
  const together = joined(SCOPE_LINES.usedBy, line.items, named.disk);
  if (together) return together;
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
