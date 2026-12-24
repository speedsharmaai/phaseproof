// A build.gradle cut into comments, strings, braces and words. Blanks are not kept. A string
// does not go on past its line, unless a backslash stands at the end of it.
const PIECE =
  /\n|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"[^"\\\n]*(?:\\[\s\S]?[^"\\\n]*)*"?|'[^'\\\n]*(?:\\[\s\S]?[^'\\\n]*)*'?|[{};]|[^\n/"'{};\t\r ]+|\//g;

export type GradlePiece = { readonly text: string; readonly at: number };

export const gradlePieces = (text: string): readonly GradlePiece[] =>
  Array.from(text.matchAll(PIECE), (found) => ({ text: found[0], at: found.index }));
