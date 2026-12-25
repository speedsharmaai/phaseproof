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

// room: how much more may still be filled in.
type Filled = { readonly text: string; readonly room: number };

const filledOnce = ({ text, room }: Filled, known: ReadonlyMap<string, string>): Filled => {
  const parts: string[] = [];
  const last = [...text.matchAll(REFERENCE)].reduce(
    (sofar, match) => {
      const [whole, braced, otherwise, bare] = match;
      const found = known.get(braced ?? bare ?? '') || otherwise;
      if (found === undefined || found.length > sofar.room) return sofar;
      parts.push(text.slice(sofar.end, match.index), found);
      return { end: match.index + whole.length, room: sofar.room - found.length };
    },
    { end: 0, room },
  );
  return { text: parts.join('') + text.slice(last.end), room: last.room };
};

const filled = (sofar: Filled, known: ReadonlyMap<string, string>, rounds: number): string => {
  if (!rounds || !sofar.text.includes('$')) return sofar.text;
  const next = filledOnce(sofar, known);
  return next.text === sofar.text ? sofar.text : filled(next, known, rounds - 1);
};

// $NAME, ${NAME} and ${NAME:-default} filled in from the same file, a few times over and never past
// a size.
export const fillReferences = (value: string, known: ReadonlyMap<string, string>): string =>
  filled({ text: value, room: MAX_FILLED }, known, MAX_ROUNDS);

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
};

// The defaults written on a line, with and without their quotes.
const defaultsOf = ({ services, crowded }: Gathering, line: string, name: string): string[] => {
  const found: string[] = [];
  withDefaults(line, crowded, (owner, fallback) => {
    const bare = fallback.replace(/^["']|["']$/g, '');
    for (const value of [fallback, bare]) {
      const isOrdinary =
        ordinary(String(owner), value, services) && ordinary(name, value, services);
      if (!isOrdinary) found.push(value);
    }
  });
  return found;
};

// The pieces of one line that could be a secret, however the line is written.
const piecesOf = (gathering: Gathering, line: string, name: string): readonly string[] => {
  const { services, crowded } = gathering;
  const flat = line.replace(ESCAPE, ' ');
  const forms = flat === line ? [line] : [line, flat];
  const inForms = forms.flatMap((form) => [
    ...form.split(BETWEEN).filter((p) => keyLike(p) && !ordinary(name, p, services)),
    ...secretParts(form, crowded),
  ]);
  return [...inForms, ...urlPasswords(line), ...defaultsOf(gathering, line, name)];
};

type Given = readonly [name: string, value: string];

// What the assignments of a file say, as they are read.
const assignments = () => {
  const names = new Set<string>();
  const known = new Map<string, string>();
  // The values with a reference in them.
  const given: Given[] = [];
  const note = (name: string, value: string, quote: string | undefined): void => {
    names.add(name);
    known.set(name, value);
    if (quote !== "'" && value.includes('$')) given.push([name, value]);
  };
  return { names, known, given, note };
};

type Known = Gathering & { readonly known: ReadonlyMap<string, string> };

const referred = (
  { known, services, crowded }: Known,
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
  const gathering = { services, crowded };
  const { names, known, given, note } = assignments();
  const pieces: string[] = [];
  const values = parseEnv(text, {
    shell,
    crowded,
    unread,
    written: (line, name) => {
      for (const piece of piecesOf(gathering, line, name)) pieces.push(piece);
    },
    assigned: note,
  })
    .filter(([name, value]) => !ordinary(name, value, services))
    .map(([, value]) => value);
  const filledIn = given.flatMap((one) => referred({ ...gathering, known }, one, unread));
  // OAUTH2_CLIENT_SECRET mixes letters and digits too, and a note has to be able to say it.
  const kept = pieces.filter((piece) => !(names.has(piece) && VARIABLE_STYLE.test(piece)));
  return [...values, ...filledIn, ...kept];
};
