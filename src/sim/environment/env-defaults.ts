// ${NAME:-default} and its relatives, nested too: each default, and the value with the defaults
// put in.
import { MAX_PER_LINE } from './env-line';
import type { Crowded } from './env-types';

// An expansion, a closing brace, or a run of anything else.
const PIECE = /\$\{(?:([A-Za-z_][A-Za-z0-9_]*)(:?[-=+]))?|\}|[^$}]+|\$/g;

// Called with the variable a default stands in for, and the default.
export type OnDefault = (name: string | undefined, fallback: string) => void;

type Frame = {
  readonly as: string;
  readonly name: string | undefined;
  readonly isDefault: boolean;
  readonly text: string;
};

type Calls = { readonly crowded: Crowded; readonly seen: OnDefault };

type Scan = { readonly open: Frame[]; readonly found: string[] };

// Adds to the frame on top. Joined as it grows: a list of parts joined at each closing brace would
// copy a deeply nested value at every level.
const add = (open: Frame[], text: string): void => {
  const top = open.pop();
  if (top) open.push({ ...top, text: top.text + text });
};

const close = ({ open, found }: Scan, { crowded, seen }: Calls): void => {
  const done = open.pop();
  if (!done) return;
  if (!done.isDefault) {
    add(open, `${done.as}${done.text}}`);
    return;
  }
  if (found.length < MAX_PER_LINE) {
    found.push(done.text);
    seen(done.name, done.text);
  } else crowded();
  add(open, done.text);
};

const take = (scan: Scan, found: RegExpExecArray, calls: Calls): void => {
  const [piece, name, operator] = found;
  if (piece.startsWith('${')) {
    scan.open.push({ as: piece, name, isDefault: Boolean(operator), text: '' });
  } else if (piece === '}' && scan.open.length > 1) close(scan, calls);
  else add(scan.open, piece);
};

export const withDefaults = (
  value: string,
  crowded: Crowded = () => {},
  seen: OnDefault = () => {},
): string[] => {
  if (!value.includes('${')) return [];
  const root: Frame = { as: '', name: undefined, isDefault: false, text: '' };
  const scan: Scan = { open: [root], found: [] };
  for (const found of value.matchAll(PIECE)) take(scan, found, { crowded, seen });
  const whole = scan.open.map((frame) => `${frame.as}${frame.text}`).join('');
  return scan.found.length ? [...scan.found, whole] : [];
};
