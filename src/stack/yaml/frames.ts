// The maps and lists that are still open while a document is read, row by row. A list of them
// stands in for the call stack, which a file can nest too deeply.
import type { Anchors } from './anchors';
import { bad, listNode, mapNode, type Entry, type MapNode, type Node } from './node';
import { isItem, type Row } from './rows';

// Block text under these keys is skipped without a note: no reader here looks at it.
const QUIET_KEYS: ReadonlySet<string> = new Set([
  'command',
  'entrypoint',
  'args',
  'description',
  'summary',
  'script',
  'test',
  'healthcheck',
]);

export const isQuietKey = (key: string): boolean => QUIET_KEYS.has(key) || key.startsWith('x-');

// The key, and the anchor, that wait for the value being read.
export type Waiting = {
  readonly key: string;
  readonly isQuoted: boolean;
  readonly line: number;
  readonly anchor: string | null;
};

// Where a finished value goes, in the map or list around it. The document's own node has none.
export type HandOver = ((node: Node) => void) | null;

type Common = {
  readonly handOver: HandOver;
  readonly indent: number;
  readonly line: number;
  // A value directly under a key no reader looks at, or an item of a list that is.
  readonly isQuiet: boolean;
};

export type ListFrame = Common & {
  readonly kind: 'list';
  readonly values: Node[];
};

export type MapFrame = Common & {
  readonly kind: 'map';
  readonly entries: Entry[];
  readonly seen: Set<string>;
  // One list for each merge key, which may name no map at all.
  readonly merges: (readonly MapNode[])[];
};

export type Frame = ListFrame | MapFrame;

export type Reading = { readonly frames: Frame[]; readonly anchors: Anchors };

export const openMap = ({ indent, line }: Row, handOver: HandOver): MapFrame => ({
  kind: 'map',
  handOver,
  indent,
  line,
  isQuiet: false,
  entries: [],
  seen: new Set(),
  merges: [],
});

// Quiet reaches a list directly under a quiet key, never a map: a map below an x- key can be
// merged into a service.
export const openBlock = (row: Row, isQuiet: boolean, handOver: HandOver): Frame =>
  isItem(row.text)
    ? { kind: 'list', indent: row.indent, line: row.line, isQuiet, values: [], handOver }
    : openMap(row, handOver);

const partsOfMerge = (source: Node, line: number): readonly MapNode[] => {
  const parts = 'list' in source ? source.list : [source];
  return parts.map((part) =>
    'entries' in part ? part : bad(line, 'a merge key that is not a map'),
  );
};

const addEntry = (frame: MapFrame, { key, isQuoted, line }: Waiting, node: Node): void => {
  if (key === '<<' && !isQuoted) {
    if (frame.merges.length) bad(line, 'two merge keys in one map');
    frame.merges.push(partsOfMerge(node, line));
    return;
  }
  if (frame.seen.has(key)) bad(line, 'a key that appears twice');
  frame.seen.add(key);
  frame.entries.push({ key, line, value: node });
};

type Item = { readonly anchor: string | null; readonly anchors: Anchors };

// An item of a list, named when an anchor stood before it.
export const toList =
  (frame: ListFrame, { anchor, anchors }: Item) =>
  (node: Node): void => {
    if (anchor) anchors.named.set(anchor, node);
    frame.values.push(node);
  };

export const toKey =
  (frame: MapFrame, waiting: Waiting, anchors: Anchors) =>
  (node: Node): void => {
    if (waiting.anchor) anchors.named.set(waiting.anchor, node);
    addEntry(frame, waiting, node);
  };

// What a merge key brings in comes after the map's own keys, and never replaces one.
const withMerged = ({ entries, seen, merges }: MapFrame): readonly Entry[] => {
  for (const each of merges.flat().flatMap((part) => part.entries)) {
    if (seen.has(each.key)) continue;
    seen.add(each.key);
    entries.push(each);
  }
  return entries;
};

export const accepts = (frame: Frame, row: Row): boolean =>
  row.indent === frame.indent && (frame.kind === 'map' || isItem(row.text));

// `after` is the row that did not fit the frame, when there is one.
export const finish = (frame: Frame, after: Row | undefined): Node => {
  if (frame.kind === 'list') return listNode(frame.line, frame.values);
  if (after && after.indent > frame.indent) bad(after.line, 'unexpected indentation');
  return mapNode(frame.line, withMerged(frame));
};
