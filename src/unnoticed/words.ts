// What both the scanner's readers of heads and of types need to agree on.

// No head or type is read further than this, which keeps a long file of them quick.
export const MAX_HEAD = 300;

// A line that starts with one of these is a statement of its own.
export const STATEMENTS: ReadonlySet<string> = new Set(
  'const let var function class export import type interface'.split(' '),
);
