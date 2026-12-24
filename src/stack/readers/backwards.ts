// What stands before a `{` of a Gradle file: the name of its block, after any `(...)`. It is read
// from the text written the other way round, so that it goes no further back than it has to.
const MAX_SPACES = 200;
const MAX_STEPS = 400;
const MAX_AFTER = 600;
const MAX_WORD = 64;

export const mirrored = (text: string): string => text.split('').reverse().join('');

// How much was passed over, and how many blanks may still be passed after it.
type Passed = { readonly length: number; readonly spare: number };

const blanks = (text: string, limit: number): number =>
  Math.min(/^[ \t\r\n]*/.exec(text)?.[0].length ?? 0, limit);

// The length up to the `(` that matches the leading `)`, or null when `text` ends before it.
const matching = (text: string): number | null => {
  if (!text.includes('(')) return null;
  const depths: number[] = [];
  for (const found of text.matchAll(/[()]/g)) {
    if (found[0] === ')') depths.push(found.index);
    else {
      depths.pop();
      if (!depths.length) return found.index + 1;
    }
  }
  return null;
};

const skipArguments = (back: string): Passed => {
  const spaces = blanks(back, MAX_SPACES);
  if (!back.startsWith(')', spaces)) return { length: spaces, spare: 0 };
  const within = back.slice(spaces, MAX_STEPS);
  const length = matching(within);
  // Giving up counts as one step past the limit.
  if (length === null) {
    return { length: spaces + within.length, spare: MAX_AFTER - MAX_STEPS - 1 };
  }
  return { length: spaces + length, spare: MAX_AFTER - spaces - length };
};

export const wordBefore = (mirror: string, at: number): string => {
  const start = mirror.length - at;
  // Most braces follow something that no name can end at.
  if (!/^[A-Za-z0-9_) \t\r\n]/.test(mirror.charAt(start))) return '';
  const back = mirror.slice(start, start + MAX_AFTER + MAX_SPACES + MAX_WORD);
  const { length, spare } = skipArguments(back);
  const rest = back.slice(length);
  return mirrored(/^[A-Za-z0-9_]{0,64}/.exec(rest.slice(blanks(rest, spare)))?.[0] ?? '');
};
