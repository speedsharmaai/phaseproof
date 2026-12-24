// The content hash of each blob in the output of `git cat-file --batch`: a header line per name,
// then that many bytes and a line break.
import { sha256 } from '../kernel';

// Where the next header starts, and the hashes found so far.
type Read = { readonly next: number; readonly hashes: Map<unknown, string> };

const readOne = (output: Buffer, { next, hashes }: Read, path: unknown): Read => {
  const lineEnd = output.indexOf(0x0a, next);
  if (lineEnd < 0) return { next: output.length, hashes };
  const [, type, size] = output.subarray(next, lineEnd).toString('utf8').split(' ');
  const start = lineEnd + 1;
  if (type !== 'blob') return { next: start, hashes };
  hashes.set(path, sha256(output.subarray(start, start + Number(size))));
  return { next: start + Number(size) + 1, hashes };
};

export const blobHashes = (output: Buffer, paths: readonly unknown[]): Map<unknown, string> =>
  paths.reduce<Read>((read, path) => readOne(output, read, path), { next: 0, hashes: new Map() })
    .hashes;
