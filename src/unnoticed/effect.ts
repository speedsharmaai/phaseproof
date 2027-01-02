// What undoing a part does: nothing at all, something no test could tell, or something to try.
import { changesImportsOnly } from './imports';
import { undo, type Part } from './parts';
import { signature } from './same';
import { hasJsxIn, scan } from './scan';
import type { Token } from './tokens';
import { bringsBackUnused } from './unused';

// The JavaScript a TypeScript file gives. `unknown` where nothing here can say.
export type Converted =
  { readonly state: 'ok'; readonly code: string } | { readonly state: 'broken' | 'unknown' };

export type Convert = (path: string, source: string) => Converted;

export type Effect = 'same' | 'imports' | 'unused' | 'tried' | 'tried-untyped';

export type Versions = {
  readonly path: string;
  readonly base: string;
  readonly current: string;
};

export type Judge = (part: Part) => Effect;

const TYPESCRIPT = /\.(?:[cm]?ts|tsx)$/;

type Read = {
  readonly versions: Versions;
  readonly convert: Convert;
  readonly current: readonly Token[];
  readonly base: () => readonly Token[] | null;
};

const isSame = (path: string, left: string, right: string): boolean => {
  const [one, other] = [left, right].map((code) => scan(code, hasJsxIn(path)));
  return Boolean(one && other && signature(one) === signature(other));
};

// `unknown` only where the question is about types and nothing can answer it.
const javaScript = (
  { versions, convert }: Pick<Read, 'versions' | 'convert'>,
  undone: string,
): 'same' | 'other' | 'unknown' => {
  const { path, current } = versions;
  if (!TYPESCRIPT.test(path)) return 'other';
  const now = convert(path, current);
  const before = convert(path, undone);
  if (now.state === 'ok' && before.state === 'ok') {
    return isSame(path, now.code, before.code) ? 'same' : 'other';
  }
  return now.state === 'unknown' || before.state === 'unknown' ? 'unknown' : 'other';
};

const leftOut = (read: Read, part: Part, undone: readonly Token[]): 'imports' | 'unused' | null => {
  if (changesImportsOnly(read.current, undone)) return 'imports';
  const isRemoval = part.kind === 'lines' && part.start === part.end;
  const base = isRemoval ? read.base() : null;
  if (!base) return null;
  const end = part.start + part.replacement.length;
  const removal = { base, current: read.current, undone, start: part.start, end };
  return bringsBackUnused(removal) ? 'unused' : null;
};

const typesOnly = (
  { versions, convert }: Pick<Read, 'versions' | 'convert'>,
  part: Part,
): Effect => {
  const types = javaScript({ versions, convert }, undo(versions.current, [part]));
  if (types === 'same') return 'same';
  return types === 'unknown' ? 'tried-untyped' : 'tried';
};

const effectOf = (read: Read, part: Part): Effect => {
  const { path, current } = read.versions;
  const text = undo(current, [part]);
  const tokens = scan(text, hasJsxIn(path));
  if (tokens && signature(tokens) === signature(read.current)) return 'same';
  const types = javaScript(read, text);
  if (types === 'same') return 'same';
  const why = tokens && leftOut(read, part, tokens);
  if (why) return why;
  return types === 'unknown' ? 'tried-untyped' : 'tried';
};

// A file that the scanner cannot read keeps every part.
export const judgeWith = (versions: Versions, convert: Convert): Judge => {
  const { path, base, current } = versions;
  const tokens = scan(current, hasJsxIn(path));
  // The types can still be asked about where the file itself cannot be read.
  if (!tokens) return (part) => typesOnly({ versions, convert }, part);
  const scanned = new Map<string, readonly Token[] | null>();
  const readBase = (): readonly Token[] | null => {
    if (!scanned.has(base)) scanned.set(base, scan(base, hasJsxIn(path)));
    return scanned.get(base) ?? null;
  };
  const read = { versions, convert, current: tokens, base: readBase };
  return (part) => effectOf(read, part);
};
