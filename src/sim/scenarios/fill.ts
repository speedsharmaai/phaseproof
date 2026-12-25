// {{name.field}} replaced by what an earlier step captured, and what a step expects held against
// what it saw.
import { isDeepStrictEqual } from 'node:util';
import { propertyOf } from './property';
import { spansIn, type Span } from './references';
import { StepFail } from './step-fail';

export type Captures = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Captures => typeof value === 'object' && value !== null;

const own = (value: unknown, name: string): value is Captures =>
  isObject(value) && Object.hasOwn(value, name);

export const getPath = (value: unknown, path: unknown): unknown =>
  String(path)
    .split('.')
    .reduce<unknown>((found, part) => (own(found, part) ? found[part] : undefined), value);

const lookup = (captures: unknown, token: string): unknown => {
  const [name = '', ...rest] = token.split('.');
  if (!own(captures, name)) {
    throw new StepFail('reference', `{{${token}}} names a capture that was not made`);
  }
  if (!rest.length) return captures[name];
  const found = getPath(captures[name], rest.join('.'));
  if (found === undefined) {
    throw new StepFail(
      'reference',
      `{{${token}}} has no value: that capture did not keep this field`,
    );
  }
  return found;
};

const joined = (text: string, spans: readonly Span[], captures: unknown): string => {
  const parts = spans.map(
    ({ start, token }, i) =>
      text.slice(spans[i - 1]?.stop ?? 0, start) + String(lookup(captures, token)),
  );
  return parts.join('') + text.slice(spans.at(-1)?.stop ?? 0);
};

// A string that is only a reference keeps the value's type.
const fillText = (text: string, captures: unknown): unknown => {
  const spans = spansIn(text);
  const [only] = spans;
  if (only && only.start === 0 && only.stop === text.length) return lookup(captures, only.token);
  return joined(text, spans, captures);
};

export const fill = (value: unknown, captures: unknown): unknown => {
  if (typeof value === 'string') return fillText(value, captures);
  if (Array.isArray(value)) return value.map((item: unknown) => fill(item, captures));
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, fill(item, captures)]),
  );
};

type Held = { readonly captures: unknown; readonly what: string };

export const subset = (value: unknown, want: unknown, { captures, what }: Held): void => {
  for (const [path, expected] of Object.entries(want ?? {})) {
    const got = getPath(value, path);
    if (!isDeepStrictEqual(got, fill(expected, captures))) {
      const missing = got === undefined ? ' (it is missing)' : '';
      throw new StepFail('field', `${what} ${path} is not what the scenario expects${missing}`);
    }
  }
};

const cents = (amount: unknown): unknown => {
  if (typeof amount !== 'number' || !Number.isInteger(amount)) return amount;
  return `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, '0')}`;
};

// The fields a capture keeps. A field written as {path} is a number of cents.
export const pick = (seen: unknown, spec: unknown): Captures => {
  if (spec === null || spec === undefined) throw new TypeError('the capture picks nothing');
  const picked = Object.entries(spec).map(([name, how]: readonly [string, unknown]) => {
    if (how === null) throw new TypeError(`the capture picks nothing for ${name}`);
    const value = getPath(seen, typeof how === 'string' ? how : propertyOf(how, 'path'));
    if (value === undefined) return [name, null];
    return [name, typeof how === 'object' ? cents(value) : value];
  });
  return Object.assign(Object.create(null), Object.fromEntries(picked));
};
