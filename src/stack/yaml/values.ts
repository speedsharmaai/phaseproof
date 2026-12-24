// The value of one key or item. It is on the same row, or the block of rows below.
import { checkAnchorName, useAlias, type Anchors } from './anchors';
import { isQuietKey, openBlock, openMap, toKey, toList } from './frames';
import type { Frame, HandOver, ListFrame, MapFrame, Reading } from './frames';
import { bad, type Node } from './node';
import { isItem, type Row } from './rows';
import { looksLikeKey, readInline, splitKey } from './scalars';

const BLOCK_HEADER = /^[|>](?:[1-9][+-]?|[+-][1-9]?)?$/;

export type Pair = { readonly row: Row; readonly next: Row | undefined };

// Block text is skipped by its indentation: the rows below that are indented further.
export type Taken = { readonly skipBelow: number | null };

const NOTHING: Taken = { skipBelow: null };

type Value = Pair & {
  readonly handOver: Exclude<HandOver, null>;
  readonly rest: string;
  readonly inList: boolean;
  readonly isQuiet: boolean;
};

type Anchored = { readonly anchor: string | null; readonly rest: string };

const takeAnchor = (rest: string, line: number): Anchored => {
  if (!rest.startsWith('&')) return { anchor: null, rest };
  const gap = rest.search(/\s/);
  const anchor = gap < 0 ? rest.slice(1) : rest.slice(1, gap);
  checkAnchorName(anchor, line);
  const after = gap < 0 ? '' : rest.slice(gap).trimStart();
  if (after.startsWith('*')) bad(line, 'an anchor on an alias');
  return { anchor, rest: after };
};

const isBelow = ({ row, inList }: Value, next: Row): boolean =>
  next.indent > row.indent || (!inList && next.indent === row.indent && isItem(next.text));

const sameRow = (value: Value, anchors: Anchors): Node => {
  const { rest, row, next, isQuiet } = value;
  const node = rest.startsWith('*')
    ? useAlias(anchors, { name: rest.slice(1), line: row.line, isQuiet })
    : readInline(rest, row.line, anchors);
  if (next && next.indent > row.indent) bad(next.line, 'text continues a value on several lines');
  return node;
};

// Block text is never read.
const blockText = ({ rest, row, isQuiet }: Value): Node => {
  if (!BLOCK_HEADER.test(rest)) bad(row.line, 'block text this reader does not understand');
  if (!isQuiet) bad(row.line, 'block text, which this reader does not read');
  return { line: row.line, unread: true };
};

// A value that goes on below leaves a block open, which delivers itself when it closes.
const read = (reading: Reading, value: Value): Taken => {
  const { rest, row, next, isQuiet, handOver } = value;
  if (!rest && next && isBelow(value, next)) {
    reading.frames.push(openBlock(next, isQuiet, handOver));
    return NOTHING;
  }
  const isText = /^[|>]/.test(rest);
  const node = !rest
    ? { line: row.line, scalar: '' }
    : isText
      ? blockText(value)
      : sameRow(value, reading.anchors);
  handOver(node);
  return isText ? { skipBelow: row.indent } : NOTHING;
};

const takeKey = (reading: Reading, frame: MapFrame, { row, next }: Pair): Taken => {
  if (isItem(row.text)) bad(row.line, 'a list item where a key was expected');
  const { key, isQuoted, rest } = splitKey(row.text, row.line);
  const { anchor, rest: after } = takeAnchor(rest, row.line);
  const handOver = toKey(frame, { key, isQuoted, line: row.line, anchor }, reading.anchors);
  const isQuiet = !isQuoted && isQuietKey(key);
  return read(reading, { rest: after, row, next, inList: false, isQuiet, handOver });
};

const takeItem = (reading: Reading, frame: ListFrame, { row, next }: Pair): Taken => {
  const rest = row.text === '-' ? '' : row.text.slice(2).trimStart();
  if (isItem(rest)) bad(row.line, 'a list inside a list item on one line');
  if (rest && looksLikeKey(rest)) {
    // `- key: value` opens a map whose keys line up with this one.
    const inner = { ...row, indent: frame.indent + row.text.length - rest.length, text: rest };
    const map = openMap(inner, toList(frame, { anchor: null, anchors: reading.anchors }));
    reading.frames.push(map);
    return takeKey(reading, map, { row: inner, next });
  }
  const { anchor, rest: after } = takeAnchor(rest, row.line);
  const handOver = toList(frame, { anchor, anchors: reading.anchors });
  const value = { rest: after, row, next, inList: true, isQuiet: frame.isQuiet, handOver };
  return read(reading, value);
};

export const takeRow = (reading: Reading, frame: Frame, pair: Pair): Taken =>
  frame.kind === 'list' ? takeItem(reading, frame, pair) : takeKey(reading, frame, pair);
