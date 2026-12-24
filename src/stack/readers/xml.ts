// A pom.xml cut into tags, comments, CDATA sections, line breaks and text.
// An opener with no end takes the rest of the text: looking again from every later one would be slow.
const PIECE =
  /<!--[\s\S]*?-->|<!--[\s\S]*|<!\[CDATA\[[\s\S]*?\]\]>|<!\[CDATA\[[\s\S]*|<[^>]*>|<[^>]*|\n|[^<\n]+/g;

export type XmlPiece =
  | { readonly kind: 'text'; readonly text: string; readonly lines: number }
  | { readonly kind: 'comment'; readonly lines: number }
  | { readonly kind: 'tag'; readonly inner: string; readonly lines: number }
  | { readonly kind: 'unclosed' };

const isOpen = (piece: string): boolean => {
  if (piece.startsWith('<!--')) return piece.length < 7 || !piece.endsWith('-->');
  if (piece.startsWith('<![CDATA[')) return !piece.endsWith(']]>');
  return !piece.endsWith('>');
};

const pieceOf = (piece: string): XmlPiece => {
  if (piece === '\n') return { kind: 'text', text: piece, lines: 1 };
  if (!piece.startsWith('<')) return { kind: 'text', text: piece, lines: 0 };
  if (isOpen(piece)) return { kind: 'unclosed' };
  const lines = piece.includes('\n') ? piece.split('\n').length - 1 : 0;
  if (piece.startsWith('<!--')) return { kind: 'comment', lines };
  if (piece.startsWith('<![CDATA[')) return { kind: 'text', text: piece.slice(9, -3), lines };
  return { kind: 'tag', inner: piece.slice(1, -1), lines };
};

export const xmlPieces = (text: string): readonly XmlPiece[] =>
  (text.match(PIECE) ?? []).map(pieceOf);
