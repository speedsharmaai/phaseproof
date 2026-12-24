// A pom.xml cut into tags, comments, CDATA sections, line breaks and text.
const PIECE = /<!--[\s\S]*?-->|<!--|<!\[CDATA\[[\s\S]*?\]\]>|<!\[CDATA\[|<[^>]*>|<|\n|[^<\n]+/g;

// An opener with no end is the last piece: looking further would take time for every one.
const UNCLOSED: ReadonlySet<string> = new Set(['<!--', '<![CDATA[', '<']);

const upToUnclosed = function* (text: string): Generator<string> {
  for (const [piece] of text.matchAll(PIECE)) {
    yield piece;
    if (UNCLOSED.has(piece)) return;
  }
};

export type XmlPiece =
  | { readonly kind: 'text'; readonly text: string; readonly lines: number }
  | { readonly kind: 'comment'; readonly lines: number }
  | { readonly kind: 'tag'; readonly inner: string; readonly lines: number }
  | { readonly kind: 'unclosed' };

const pieceOf = (piece: string): XmlPiece => {
  if (UNCLOSED.has(piece)) return { kind: 'unclosed' };
  if (piece === '\n') return { kind: 'text', text: piece, lines: 1 };
  if (!piece.startsWith('<')) return { kind: 'text', text: piece, lines: 0 };
  const lines = piece.includes('\n') ? piece.split('\n').length - 1 : 0;
  if (piece.startsWith('<!--')) return { kind: 'comment', lines };
  if (piece.startsWith('<![CDATA[')) return { kind: 'text', text: piece.slice(9, -3), lines };
  return { kind: 'tag', inner: piece.slice(1, -1), lines };
};

export const xmlPieces = (text: string): readonly XmlPiece[] =>
  Array.from(upToUnclosed(text), pieceOf);
