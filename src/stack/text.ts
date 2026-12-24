// A file's bytes as text, and the limit on the length of its lines.
const MAX_LINE = 4096;
export const LONG_LINES = 'lines over 4,096 characters not read';

// Whole pairs of bytes after the two of the byte order mark.
const pairs = (bytes: Buffer): Buffer => bytes.subarray(2, 2 + ((bytes.length - 2) & ~1));

export const decode = (bytes: Buffer): string => {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return bytes.subarray(3).toString('utf8');
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return pairs(bytes).toString('utf16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return Buffer.from(pairs(bytes)).swap16().toString('utf16le');
  }
  return bytes.toString('utf8');
};

export type Capped = { readonly lines: readonly string[]; readonly isLong: boolean };

// A line over the limit is read as an empty one.
export const capLines = (lines: readonly string[]): Capped => {
  const isLong = lines.some((line) => line.length > MAX_LINE);
  if (!isLong) return { lines, isLong };
  return { lines: lines.map((line) => (line.length > MAX_LINE ? '' : line)), isLong };
};

export const capText = (text: string): { readonly text: string; readonly isLong: boolean } => {
  if (text.length <= MAX_LINE) return { text, isLong: false };
  const { lines, isLong } = capLines(text.split('\n'));
  return { text: isLong ? lines.join('\n') : text, isLong };
};
