// Everything one env file gives to hide: what its assignments are read as, and then, however a
// line is written, its key-like pieces, URL passwords and defaults. The second part does not depend
// on understanding the line.
import { MIN_LENGTH, ordinary } from '../../kernel';
import { withDefaults } from './env-defaults';
import { parseEnv } from './env-parse';
import type { Crowded } from './env-types';
import { secretParts, urlPasswords } from './secret-parts';

const REFERENCE =
  /\$(?:\{([A-Za-z_][A-Za-z0-9_]*)(?::?[-=]([^{}$]*))?\}|([A-Za-z_][A-Za-z0-9_]*))/g;
const LEFT = /\$\{[^{}]*\}|\$[A-Za-z_][A-Za-z0-9_]*/;
const VARIABLE_STYLE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/;
const MAX_ROUNDS = 5;
const MAX_FILLED = 16 * 1024;
// What a line is cut into to find key-like pieces, whatever its form.
const BETWEEN = /[\s"'`${}()[\];&|<>,@:/?=]+/;
// \n, \", \uXXXX and the like, escaped any number of times: JSON inside a JSON string writes \\n.
const ESCAPE = /\\+(?:u[0-9A-Fa-f]{4}|[nrt"'/])?/g;

const keyLike = (piece: string): boolean =>
  piece.length >= 8 && /[A-Za-z]/.test(piece) && /[0-9]/.test(piece);

type Filling = { room: number };

const filledOnce = (text: string, known: ReadonlyMap<string, string>, filling: Filling): string =>
  text.replace(REFERENCE, (whole: string, ...groups: readonly unknown[]) => {
    const [braced, otherwise, bare] = groups.map((group) =>
      typeof group === 'string' ? group : undefined,
    );
    const found = known.get(braced ?? bare ?? '') || otherwise;
    if (found === undefined || found.length > filling.room) return whole;
    Object.assign(filling, { room: filling.room - found.length });
    return found;
  });

const filled = (
  text: string,
  known: ReadonlyMap<string, string>,
  { filling, rounds }: { readonly filling: Filling; readonly rounds: number },
): string => {
  if (!rounds || !text.includes('$')) return text;
  const next = filledOnce(text, known, filling);
  return next === text ? text : filled(next, known, { filling, rounds: rounds - 1 });
};

// $NAME, ${NAME} and ${NAME:-default} filled in from the same file, a few times over and never past
// a size.
export const fillReferences = (value: string, known: ReadonlyMap<string, string>): string =>
  filled(value, known, { filling: { room: MAX_FILLED }, rounds: MAX_ROUNDS });

type Assigned = {
  readonly name: string;
  readonly filled: string;
  readonly services: readonly string[];
};

// Whether words that touch a reference nothing could fill in would stay visible.
const loose = ({ name, filled: text, services }: Assigned): boolean => {
  const parts = text.split(LEFT);
  if (parts.length < 2) return false;
  return parts.some((part, i) => {
    const runs = part.split(BETWEEN);
    const before = i ? [runs[0] ?? ''] : [];
    const after = i < parts.length - 1 ? [runs.at(-1) ?? ''] : [];
    return [...before, ...after].some(
      (run) => run.length >= MIN_LENGTH && !keyLike(run) && !ordinary(name, run, services),
    );
  });
};

export type EnvReading = {
  // The file is run by a shell (.envrc).
  readonly shell?: boolean;
  readonly services?: readonly string[];
  readonly crowded?: Crowded;
  readonly unread?: (name: string) => void;
};

type Gathering = {
  readonly services: readonly string[];
  readonly crowded: Crowded;
  readonly pieces: string[];
};

// The pieces of one line that could be a secret, however the line is written.
const piecesOf = ({ services, crowded, pieces }: Gathering, line: string, name: string): void => {
  const flat = line.replace(ESCAPE, ' ');
  for (const form of flat === line ? [line] : [line, flat]) {
    for (const piece of form.split(BETWEEN)) {
      if (keyLike(piece) && !ordinary(name, piece, services)) pieces.push(piece);
    }
    for (const part of secretParts(form, crowded)) pieces.push(part);
  }
  for (const password of urlPasswords(line)) pieces.push(password);
  withDefaults(line, crowded, (owner, fallback) => {
    const bare = fallback.replace(/^["']|["']$/g, '');
    for (const value of [fallback, bare]) {
      const isOrdinary =
        ordinary(String(owner), value, services) && ordinary(name, value, services);
      if (!isOrdinary) pieces.push(value);
    }
  });
};

type Given = readonly [name: string, value: string];

type Collected = Gathering & {
  readonly names: Set<string>;
  readonly known: Map<string, string>;
  // The values with a reference in them.
  readonly given: Given[];
};

const note = (into: Collected, [name, value]: Given, quote: string | undefined): void => {
  into.names.add(name);
  into.known.set(name, value);
  if (quote !== "'" && value.includes('$')) into.given.push([name, value]);
};

const referred = (
  { known, services, crowded }: Collected,
  [name, value]: Given,
  unread: (name: string) => void,
): readonly string[] => {
  const text = fillReferences(value, known);
  const isNew = text !== value;
  const whole = isNew && !ordinary(name, text, services) ? [text] : [];
  const parts = isNew ? secretParts(text, crowded) : [];
  if (loose({ name, filled: text, services })) unread(name);
  return [...whole, ...parts];
};

export const readEnv = (
  text: string,
  { shell = false, services = [], crowded = () => {}, unread = () => {} }: EnvReading = {},
): string[] => {
  const into: Collected = {
    services,
    crowded,
    pieces: [],
    names: new Set(),
    known: new Map(),
    given: [],
  };
  const values = parseEnv(text, {
    shell,
    crowded,
    unread,
    written: (line, name) => piecesOf(into, line, name),
    assigned: (name, value, quote) => note(into, [name, value], quote),
  })
    .filter(([name, value]) => !ordinary(name, value, services))
    .map(([, value]) => value);
  const filledIn = into.given.flatMap((given) => referred(into, given, unread));
  // OAUTH2_CLIENT_SECRET mixes letters and digits too, and a note has to be able to say it.
  const pieces = into.pieces.filter(
    (piece) => !(into.names.has(piece) && VARIABLE_STYLE.test(piece)),
  );
  return [...values, ...filledIn, ...pieces];
};
