// The assignment that starts at one place of a line.
import { withDefaults } from './env-defaults';
import { QUOTES, type Line } from './env-line';
import { beforeNext, closing, readings } from './env-text';
import { ASSIGNMENT, type Continued, type Found, type Lines, type Settings } from './env-types';
import { unclear } from './env-unclear';

const OPENS_ASSIGNED = /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*[=:]/;

export type Position = {
  readonly i: number;
  readonly line: Line;
  // Where assignments may begin after the line's own start.
  readonly next: readonly number[];
  readonly following: Lines;
  readonly settings: Settings;
  readonly inside: boolean;
  // Where the value that runs into this line closes, or -1.
  readonly closes: number;
};

// What one assignment of a file leaves for the next.
export type State = {
  // The first of the next starts past the values looked at so far.
  readonly after: number;
  readonly open: Continued;
};

type Assignment = {
  readonly start: number;
  readonly name: string;
  readonly sign: string;
  // The text after the sign, up to the quote that wraps the whole assignment.
  readonly rest: string;
  readonly from: number;
  // The next place an assignment may begin after this value's start.
  readonly until: number | undefined;
};

// export "NAME=value": the value ends where that quote does.
const insideWrapper = (text: string, start: number, raw: string): string => {
  const quote = text.charAt(start - 1);
  const wrapper = start && QUOTES.has(quote) ? raw.indexOf(quote) : -1;
  return wrapper === -1 ? raw : raw.slice(0, wrapper);
};

// after: as in State, moved past this value's start.
const assignmentAt = (
  { line, next }: Position,
  start: number,
  after: number,
): (Assignment & { readonly after: number }) | null => {
  const found = ASSIGNMENT.exec(line.text.slice(start));
  if (!found) return null;
  const [whole, name = '', sign = '', raw = ''] = found;
  const from = start + whole.length - raw.length;
  const rest = insideWrapper(line.text, start, raw);
  const first = next.findIndex((at) => at > from);
  const moved = Math.max(after, first === -1 ? next.length : first);
  return { start, name, sign, rest, from, until: next[moved], after: moved };
};

// A line that does not open with an assignment, or has shell joining before this one, is a
// command: a space ends the value.
const isCommand = ({ line, settings }: Position, start: number): boolean =>
  settings.shell ||
  !OPENS_ASSIGNED.test(line.text) ||
  /[;({]|&&|\|\|/.test(line.text.slice(0, start));

const valuesOf = (position: Position, found: Assignment): readonly string[] => {
  const { line, following } = position;
  const { start, rest, from, until } = found;
  const read = readings(rest, following);
  const upToNext = until === undefined ? [] : [beforeNext(line.text.slice(from, until))];
  const plain = rest.trim();
  if (/^["'`]/.test(plain)) return [...read, ...upToNext];
  const word = isCommand(position, start) ? [plain.split(/[\s;&|)]/, 1)[0] ?? ''] : [];
  return [...read, ...upToNext, beforeNext(plain), ...word];
};

// What looks like an assignment inside quotes, in an array or in the middle of a quoted value is
// only text.
const isReal = ({ line, inside, closes }: Position, start: number): boolean => {
  if (inside && (closes === -1 || start <= closes)) return false;
  const around = line.pairs.find(([, to]) => to >= start);
  if (around && around[0] < start - 1) return false;
  const list = line.text.lastIndexOf('=(', start - 2);
  return !(start && list !== -1 && line.text.indexOf(')', list) === -1);
};

const continued = (line: string): boolean => (/(?<!\\)\\*$/.exec(line)?.[0].length ?? 0) % 2 === 1;

const isUnclear = (position: Position, found: Assignment): boolean => {
  const { line, following, settings } = position;
  const { sign, rest, from, until } = found;
  const plain = rest.trim();
  if (sign === '+=' || plain.startsWith('(') || continued(line.text)) return true;
  const joined = /^\s*["']/.test(rest) ? [plain, ...following].join('\n') : plain;
  const stop =
    until === undefined ? joined.length : until - from - (rest.length - rest.trimStart().length);
  return unclear(joined, stop, settings.shell);
};

// A value that opens a quote its line does not close runs to the line that closes it.
const openedBy = (
  { i, inside, following }: Position,
  plain: string,
  open: Continued,
): Continued => {
  const quote = plain.charAt(0);
  if (!QUOTES.has(quote) || inside || i <= open.until) return open;
  if (closing(plain.slice(1), quote) !== -1) return open;
  const lines = following.findIndex((line) => closing(line, quote) !== -1);
  if (lines === -1) return open;
  return { until: i + 1 + lines, at: closing(following[lines] ?? '', quote) };
};

type Read = { readonly values: readonly Found[]; readonly state: State };

export const valuesAt = (position: Position, start: number, state: State): Read => {
  const found = assignmentAt(position, start, state.after);
  if (!found) return { values: [], state };
  const { settings } = position;
  const { name, rest, after } = found;
  const values = valuesOf(position, found);
  const plain = rest.trim();
  const real = isReal(position, start);
  if (real && isUnclear(position, found)) settings.unread(name);
  if (real) settings.assigned(name, values[0] ?? '', plain[0]);
  const all = values.flatMap((value) => [value, ...withDefaults(value, settings.crowded)]);
  return {
    values: all.map((value) => [name, value]),
    state: { after, open: openedBy(position, plain, state.open) },
  };
};
