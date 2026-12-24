// pom.xml: the project's own name and its runtime dependencies.
import { Unreadable } from '../yaml';
import { collect, POM_LEAVES, type PomDependency } from './pom-dependency';
import type { Dependency, Manifest, Read } from './read';
import { xmlPieces, type XmlPiece } from './xml';

// The element whose text is being gathered.
type Leaf = { readonly tag: string; readonly parts: string[] };

type Place = {
  readonly line: number;
  readonly dep: PomDependency | null;
  readonly leaf: Leaf | null;
  readonly name: string | null;
};

type Found = {
  readonly open: string[];
  readonly deps: Dependency[];
  readonly problems: string[];
};

const unclosed = (): never => {
  throw new Unreadable('an XML element or comment that is never closed');
};

// The next tag ends the text of a leaf.
const endLeaf = ({ open }: Found, place: Place): Place => {
  const { leaf, dep, name } = place;
  if (!leaf) return place;
  const value = leaf.parts.join('').trim();
  if (dep) return { ...place, leaf: null, dep: { ...dep, [leaf.tag]: value } };
  const isOwn = leaf.tag === 'artifactId' && open.length === 2 && open[0] === 'project';
  return { ...place, leaf: null, name: isOwn ? (name ?? value) : name };
};

const closeTag = (found: Found, place: Place, closing: string): Place => {
  const { open } = found;
  if (open.at(-1) !== closing) throw new Unreadable('XML elements closed out of order');
  const isDependency = open.length === 3 && closing === 'dependency';
  open.pop();
  if (!place.dep || !isDependency) return place;
  collect(found, place.dep);
  return { ...place, dep: null };
};

const isDependencyAt = (open: readonly string[]): boolean =>
  open.length === 3 &&
  open[0] === 'project' &&
  open[1] === 'dependencies' &&
  open[2] === 'dependency';

const isOwnName = (open: readonly string[]): boolean =>
  open.length === 2 && open[0] === 'project' && open[1] === 'artifactId';

const openInside = (open: readonly string[], place: Place, tag: string): Place => {
  const { dep, line } = place;
  if (!dep) return isOwnName(open) ? { ...place, leaf: { tag, parts: [] } } : place;
  if (open.length !== 4 || !POM_LEAVES.has(tag)) return place;
  const at = tag === 'artifactId' ? { ...dep, artifactLine: line } : dep;
  return { ...place, dep: at, leaf: { tag, parts: [] } };
};

const openTag = ({ open }: Found, place: Place, inner: string): Place => {
  const tag = /^[^ \t\r\n/]*/.exec(inner)?.[0] ?? '';
  if (inner.endsWith('/')) return place;
  open.push(tag);
  return openInside(open, place, tag);
};

const readTag = (found: Found, before: Place, piece: XmlPiece & { kind: 'tag' }): Place => {
  const ended = endLeaf(found, before);
  const place = { ...ended, line: ended.line + piece.lines };
  const { inner } = piece;
  if (inner.startsWith('?') || inner.startsWith('!')) return place;
  if (inner.startsWith('/')) return closeTag(found, place, inner.slice(1).trim());
  // A dependency is remembered by the line its tag begins on.
  const next = openTag(found, place, inner);
  const isNew = isDependencyAt(found.open) && !inner.endsWith('/');
  return isNew ? { ...next, dep: { line: ended.line } } : next;
};

// Most pieces end no line, and then nothing changes.
const passed = (place: Place, lines: number): Place =>
  lines ? { ...place, line: place.line + lines } : place;

const step = (found: Found, place: Place, piece: XmlPiece): Place => {
  switch (piece.kind) {
    case 'unclosed':
      endLeaf(found, place);
      return unclosed();
    case 'tag':
      return readTag(found, place, piece);
    case 'text':
      place.leaf?.parts.push(piece.text);
      return passed(place, piece.lines);
    case 'comment':
      return passed(place, piece.lines);
  }
};

export const readPom = (text: string): Read<Manifest> => {
  const found: Found = { open: [], deps: [], problems: [] };
  const start: Place = { line: 1, dep: null, leaf: null, name: null };
  const { name } = xmlPieces(text).reduce((place, piece) => step(found, place, piece), start);
  if (found.open.length) unclosed();
  return { value: { name, deps: found.deps }, problems: found.problems };
};
