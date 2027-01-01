// What `approve` signs from the `**Touches:**` and `**Used by:**` lines, or why it will not.
import { printable } from '../kernel';
import type { Reader, ScopeLine, Touches } from '../phase';
import type { Disk, Refused } from './scope-entry';
import { touchesFrom } from './touches-lines';
import { readersFrom, type Named } from './used-by-lines';

export type Signed = { readonly touches?: Touches; readonly usedBy?: readonly Reader[] };

export type PlanLines =
  { readonly ok: true; readonly signed: Signed; readonly notes: readonly string[] } | Refused;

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
