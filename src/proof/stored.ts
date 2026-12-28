import type { Fingerprint } from '../gate';
import { entriesOf, field } from '../kernel';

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
