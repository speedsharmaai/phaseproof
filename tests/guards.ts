// Says what a value is before a test reads it. A guard looks at everything its type claims.
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { Judged } from '../src/hosts';
import { field, isRecord } from '../src/kernel';

export type Guard<T> = (value: unknown) => value is T;
export type Guarded<G> = G extends Guard<infer T> ? T : never;

export const isText = (value: unknown): value is string => typeof value === 'string';
export const isNumber = (value: unknown): value is number => typeof value === 'number';
export const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
export const isNull = (value: unknown): value is null => value === null;

export const listOfKind =
  <T>(isItem: Guard<T>): Guard<T[]> =>
  (value): value is T[] =>
    Array.isArray(value) && value.every((item) => isItem(item));

export const mapOfKind =
  <T>(isItem: Guard<T>): Guard<Record<string, T>> =>
  (value): value is Record<string, T> =>
    isRecord(value) && Object.values(value).every((item) => isItem(item));

export const either =
  <A, B>(isFirst: Guard<A>, isSecond: Guard<B>): Guard<A | B> =>
  (value): value is A | B =>
    isFirst(value) || isSecond(value);

export const optional = <T>(isKind: Guard<T>): Guard<T | undefined> =>
  either(isKind, (value): value is undefined => value === undefined);

type Shape = Readonly<Record<string, Guard<unknown>>>;

// An object with at least these keys. Others stay in it, so a whole comparison still sees them.
export const shape =
  <S extends Shape>(fields: S): Guard<{ [K in keyof S]: Guarded<S[K]> }> =>
  (value): value is { [K in keyof S]: Guarded<S[K]> } =>
    isRecord(value) && Object.entries(fields).every(([key, isKind]) => isKind(field(value, key)));

// A value that was already read, once a guard has looked at it.
export const checked = <T>(value: unknown, isKind: Guard<T>): T => {
  if (!isKind(value)) {
    assert.fail(`not what the test expects: ${String(JSON.stringify(value)).slice(0, 200)}`);
  }
  return value;
};

export const must = <T>(value: T | null | undefined, what = 'a value'): T => {
  if (value === null || value === undefined) assert.fail(`${what} is not there`);
  return value;
};

export const first = <T>(list: readonly T[]): T => must(list[0], 'a first entry');

export const last = <T>(list: readonly T[]): T => must(list.at(-1), 'a last entry');

export const reasonOf = (judged: Judged): string => {
  if (judged.allow) assert.fail('the call was allowed, so there is no reason');
  return judged.reason;
};

// What stands at the end of a path of keys, or undefined where the path stops.
export const dig = (value: unknown, ...keys: readonly string[]): unknown =>
  keys.reduce((held, key) => field(held, key), value);

export const portOf = (server: Server): number => {
  const address = server.address();
  if (address === null || typeof address === 'string') assert.fail('no port to listen on');
  return address.port;
};

// The same object without one key, for a test that takes a key away.
export const without = (object: object, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));
