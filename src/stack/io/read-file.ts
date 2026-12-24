import { readFileSync } from 'node:fs';
import { attempt } from '../../kernel';
import { decode } from '../text';

const BINARY =
  'it looks binary, or it is in an encoding that is not read (UTF-8 and UTF-16 with a byte order mark are)';

export type FileText =
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly reason: string };

export const readFileText = (file: string): FileText => {
  const bytes = attempt(() => readFileSync(file));
  if (!bytes.ok) return { ok: false, reason: 'the file could not be opened' };
  const text = decode(bytes.value).replace(/\r\n/g, '\n');
  return text.includes('\0') ? { ok: false, reason: BINARY } : { ok: true, text };
};
