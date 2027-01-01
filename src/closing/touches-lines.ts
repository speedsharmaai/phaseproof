// What `approve` signs from the `**Touches:**` line.
import { isAbsolute } from 'node:path';
import { printable, toForwardSlashes } from '../kernel';
import { cleanPath, SCOPE_LINES, type ScopeLine, type Touches } from '../phase';
import { joined, outside, refused, unread, type Disk, type Refused } from './scope-entry';

type Entry = { readonly ok: true; readonly value: string; readonly note: string | null };

const NOT_A_LIMIT =
  'Name the files and folders this phase may change, write any, or take the line out';

const WHOLE_PROJECT =
  '**Touches:** in scope.md is ".", the whole project. Write any if this phase may change every file, or name the files and folders it may change';

// The parts before the first `*`, followed on disk.
const headOf = (written: string, before: readonly string[], disk: Disk): string[] | null => {
  const literal = before.join('/') || (isAbsolute(written) ? '/' : '');
  const found = literal ? disk.now(literal) : null;
  if (found?.kind === 'outside') return null;
  return found === null || found.kind === 'root' ? [] : [found.path];
};

// A slash at the end means every file below. After a last part with one star, `**` alone would
// also take the files beside those folders.
const below = (signed: string, last: string): string =>
  `${signed}/${last !== '**' && last.includes('*') ? '**/*' : '**'}`;

const pattern = (written: string, disk: Disk): Entry | Refused => {
  const parts = toForwardSlashes(written).split('/');
  const first = parts.findIndex((part) => part.includes('*'));
  const head = headOf(written, parts.slice(0, first), disk);
  if (head === null || parts.slice(first).includes('..')) {
    return outside(SCOPE_LINES.touches, written);
  }
  const rest = parts.slice(first).filter((part) => part !== '' && part !== '.');
  const signed = [...head, ...rest].join('/');
  const value = parts.at(-1) === '' ? below(signed, rest.at(-1) ?? '') : signed;
  return { ok: true, value, note: null };
};

// A path that is not there is signed as it is written, a folder with its slash.
const touched = (written: string, disk: Disk): Entry | Refused => {
  if (written.includes('*')) return pattern(written, disk);
  const { path, kind } = disk.now(written);
  if (kind === 'outside') return outside(SCOPE_LINES.touches, written);
  if (kind === 'root') return refused(WHOLE_PROJECT);
  const hasSlash = toForwardSlashes(written).endsWith('/');
  if (kind !== 'missing') {
    return { ok: true, value: kind === 'folder' ? `${path}/` : path, note: null };
  }
  const note = hasSlash
    ? null
    : `${printable(written)} does not exist yet, so it is read as one file. End it with a slash if it is a folder.`;
  return { ok: true, value: hasSlash ? `${path}/` : path, note };
};

type Touched = Refused | { readonly ok: true; readonly touches: Touches; readonly notes: string[] };

// "any" and "." stand for everything, so neither goes with another entry.
const everything = (written: readonly string[]): Touched | null => {
  if (!written.some((path) => path === '.' || path.toLowerCase() === 'any')) return null;
  if (written.length > 1) {
    return refused(
      `**Touches:** in scope.md mixes "any" or "." with other entries. ${NOT_A_LIMIT}`,
    );
  }
  return written[0] === '.' ? refused(WHOLE_PROJECT) : { ok: true, touches: 'any', notes: [] };
};

export const touchesFrom = (line: ScopeLine, disk: Disk): Touched => {
  const why = unread(SCOPE_LINES.touches, line);
  if (why !== null) return refused(why);
  const together = joined(SCOPE_LINES.touches, line.items, disk);
  if (together) return together;
  const written = line.items.map(cleanPath).filter((path) => path && path.toLowerCase() !== 'none');
  if (written.length === 0) {
    return refused(
      `**Touches:** in scope.md is empty or says none, which would leave no file to change. ${NOT_A_LIMIT}`,
    );
  }
  const whole = everything(written);
  if (whole) return whole;
  const entries = written.map((path) => touched(path, disk));
  const bad = entries.find((entry) => !entry.ok);
  if (bad) return bad;
  const signed = entries.flatMap((entry) => (entry.ok ? [entry] : []));
  const notes = signed.flatMap(({ note }) => note ?? []);
  return { ok: true, touches: signed.map(({ value }) => value), notes };
};
