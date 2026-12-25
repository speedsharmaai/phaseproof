// How the fields of `docker inspect` are read. Its answer is data from outside: any field may be
// missing or be of another shape, and what is not as expected is never taken for empty.
import { isRecord } from '../../kernel';

export type Fields = Readonly<Record<string, unknown>>;

export const fieldsOf = (value: unknown): Fields => (isRecord(value) ? value : {});

export const at = (value: unknown, ...path: readonly string[]): unknown =>
  path.reduce<unknown>((found, name) => fieldsOf(found)[name], value);

// A single value where a list belongs is one entry, so it is looked at rather than passed over.
export const listOf = (value: unknown): readonly unknown[] => {
  if (Array.isArray(value)) return value;
  return value === null || value === undefined ? [] : [value];
};

export const isNone = (value: unknown): boolean => {
  if (value === null || value === undefined) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return value === '' || value === false || value === 0;
};

export const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

// The next four read a field as its own kind allows, not as the kind docker should have sent: a
// field of another shape still has entries to judge, or stops the command.
export const entriesOf = (value: unknown): readonly (readonly [string, unknown])[] =>
  Object.entries(value ?? {});

export const isIterable = (value: unknown): value is Iterable<unknown> =>
  typeof value === 'string' ||
  (typeof value === 'object' && value !== null && Symbol.iterator in value);

export const itemsOf = (value: unknown): readonly unknown[] => {
  const list = value ?? [];
  if (isIterable(list)) return [...list];
  throw new TypeError('docker inspect holds a field that is not a list');
};

export const lengthOf = (value: unknown): number =>
  typeof value === 'string' || Array.isArray(value)
    ? value.length
    : Number(at(value, 'length') ?? 0);

export const portsOf = (bindings: unknown): readonly string[] =>
  entriesOf(bindings).map(([port]) => port.split('/')[0] ?? port);

export const namesOf = (list: unknown): string => listOf(list).join(', ');
