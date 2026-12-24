// Reading a value from a stored file. It can be of any shape, and is taken the way 1.0.4 took it:
// what that could not read ends in a TypeError here too.
import type { Fingerprint } from '../gate';
type Held = Readonly<Record<string, unknown>>;

const isMissing = (value: unknown): value is null | undefined =>
  value === null || value === undefined;

// A property, or undefined when there is nothing to read it from.
export const field = (value: unknown, key: string): unknown => {
  if (isMissing(value)) return undefined;
  const held: Held = Object(value);
  return held[key];
};

// A property of something that has to be there.
export const needed = (value: unknown, key: string): unknown => {
  if (isMissing(value)) {
    throw new TypeError(`Cannot read properties of ${value} (reading '${key}')`);
  }
  return field(value, key);
};

export const listOf = (value: unknown): readonly unknown[] => {
  if (!Array.isArray(value)) throw new TypeError('not a list');
  return value;
};

export const textValue = (value: unknown): string => {
  if (typeof value !== 'string') throw new TypeError('not a text');
  return value;
};

export const entriesOf = (value: unknown): readonly (readonly [string, unknown])[] => {
  if (isMissing(value)) throw new TypeError('Cannot convert undefined or null to object');
  return Object.entries(Object(value));
};

// The hashes a check run stored. One that is not text can equal no hash of a file, and counts as
// changed, as it did.
export const storedFingerprint = (value: unknown): Fingerprint => {
  const hashes = (side: unknown): Readonly<Record<string, string>> =>
    Object.fromEntries(
      entriesOf(side).map(([path, hash]) => [path, typeof hash === 'string' ? hash : '']),
    );
  return {
    tracked: hashes(field(value, 'tracked')),
    untracked: hashes(field(value, 'untracked')),
  };
};
