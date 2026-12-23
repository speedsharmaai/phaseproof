// The content hash of each blob in the output of `git cat-file --batch`: a header line per name,
// then that many bytes and a line break.
import { sha256 } from '../kernel';

export const blobHashes = (output: Buffer, paths: readonly string[]): Map<string, string> => {
  const found = new Map<string, string>();
  paths.reduce((at, path) => {
    const lineEnd = output.indexOf(0x0a, at);
    if (lineEnd < 0) return output.length;
    const [, type, size] = output.subarray(at, lineEnd).toString('utf8').split(' ');
    const start = lineEnd + 1;
    if (type !== 'blob') return start;
    found.set(path, sha256(output.subarray(start, start + Number(size))));
    return start + Number(size) + 1;
  }, 0);
  return found;
};
