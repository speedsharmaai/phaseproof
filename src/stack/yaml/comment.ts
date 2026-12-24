// A quote opens a string only where a value can begin, and `#` a comment only after a space. An
// unclosed quote takes the rest of the line.
const PIECE = /(?<![^\s[,{])"[^"\\]*(?:\\[\s\S]?[^"\\]*)*"?|(?<![^\s[,{])'[^']*'?|(?<!\S)#/g;

export const stripComment = (line: string): string => {
  if (!line.includes('#')) return line;
  // A line that is only a comment needs no reading.
  if (line.trimStart().startsWith('#')) return line.slice(0, line.indexOf('#'));
  for (const found of line.matchAll(PIECE)) {
    if (found[0] === '#') return line.slice(0, found.index);
  }
  return line;
};
