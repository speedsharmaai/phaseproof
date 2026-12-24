// The paths a fact is bound to: a file, a folder that ends with `/`, or `*` and `**`.
import { foldName } from '../kernel';

// One part of a path against one part of a pattern, where `*` stands for any run of characters.
const partMatches = (pattern: string, part: string): boolean => {
  const [first = '', ...rest] = pattern.split('*');
  const last = rest.at(-1);
  if (last === undefined) return part === first;
  const end = part.length - last.length;
  if (!part.startsWith(first) || !part.endsWith(last) || end < first.length) return false;
  const between = part.slice(0, end);
  // Each piece is taken at the earliest place it fits, which leaves the most for the next one.
  const reached = rest.slice(0, -1).reduce((from: number, piece) => {
    const at = from < 0 ? -1 : between.indexOf(piece, from);
    return at < 0 ? -1 : at + piece.length;
  }, first.length);
  return reached >= 0;
};

// Which counts of path parts the pattern read so far can stand for.
type Reached = readonly boolean[];

const step = (parts: readonly string[], reached: Reached, pattern: string): Reached => {
  if (pattern !== '**') {
    return reached.map((_, count) => {
      const part = parts[count - 1];
      return Boolean(reached[count - 1]) && part !== undefined && partMatches(pattern, part);
    });
  }
  const first = reached.indexOf(true);
  return reached.map((_, count) => first >= 0 && count >= first);
};

export const globMatches = (pattern: string, path: string): boolean => {
  const wanted = foldName(pattern);
  const found = foldName(path);
  if (wanted.endsWith('/')) return found.startsWith(wanted);
  if (!wanted.includes('*')) return found === wanted;
  const parts = found.split('/');
  const nothing = [true, ...parts.map(() => false)];
  const reached = wanted
    .split('/')
    .map((part) => (/^\*{2,}$/.test(part) ? '**' : part.replace(/\*+/g, '*')))
    .reduce((before: Reached, part) => step(parts, before, part), nothing);
  return reached[parts.length] === true;
};
