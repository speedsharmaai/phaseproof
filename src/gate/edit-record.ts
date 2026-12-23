// The last code edit a session made, as recorded.
import { isRecord } from '../kernel';

export type LastEdit = { readonly at: number | null; readonly mtime: number | null };

export const parseEditRecord = (raw: unknown): LastEdit => {
  const record = isRecord(raw) ? raw : {};
  const at = Date.parse(String(record['at'] ?? ''));
  const mtime = record['mtime'];
  return {
    at: Number.isFinite(at) ? at : null,
    mtime: typeof mtime === 'number' && Number.isFinite(mtime) ? mtime : null,
  };
};
