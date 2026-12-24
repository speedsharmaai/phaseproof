// What `allow` wrote down about a reviewer's program. The file can be edited by hand.
import { isRecord } from '../kernel';

export type RecordedPath =
  | { readonly kind: 'path'; readonly path: string }
  | { readonly kind: 'unusable'; readonly written: unknown };

export const recordedPath = (record: unknown): RecordedPath => {
  const written = isRecord(record) ? record['path'] : undefined;
  return typeof written === 'string'
    ? { kind: 'path', path: written }
    : { kind: 'unusable', written };
};
