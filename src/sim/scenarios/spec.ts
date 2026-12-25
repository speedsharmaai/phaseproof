// An OpenAPI file as JSON, or as the plain YAML such files are written in: maps, lists and one
// value or [ ] { } collection a line.
import { parseJson, setField } from '../../kernel';
import { readFlow } from './spec-flow';
import { scalar, SpecError } from './spec-value';

type SpecRow = { readonly indent: number; readonly text: string };

type Frame = { readonly indent: number } & (
  | { readonly kind: 'list'; readonly out: unknown[] }
  // `waiting` holds the key whose value is on the rows below.
  | { readonly kind: 'map'; readonly out: Record<string, unknown>; readonly waiting: string[] }
);

const inline = (text: string): unknown => (/^[[{]/.test(text) ? readFlow(text) : scalar(text));

const rowsOf = (text: string): readonly SpecRow[] =>
  text
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, ''))
    .filter((line) => line.trim() && line.trim() !== '---')
    .map((line) => ({ indent: line.length - line.trimStart().length, text: line.trim() }));

const isItem = (row: SpecRow): boolean => row.text.startsWith('- ');

const openFrame = (row: SpecRow): Frame =>
  isItem(row)
    ? { kind: 'list', indent: row.indent, out: [] }
    : { kind: 'map', indent: row.indent, out: {}, waiting: [] };

const accepts = (frame: Frame, row: SpecRow): boolean =>
  row.indent === frame.indent && (frame.kind === 'list') === isItem(row);

// Gives the key that waits its value: the block that starts on this row, or nothing.
const settleKey = (frames: Frame[], row: SpecRow): void => {
  const frame = frames.at(-1);
  if (frame?.kind !== 'map') return;
  const key = frame.waiting.pop();
  if (key === undefined) return;
  const isBelow = row.indent > frame.indent || (row.indent === frame.indent && isItem(row));
  if (!isBelow) {
    setField(frame.out, key, null);
    return;
  }
  const child = openFrame(row);
  setField(frame.out, key, child.out);
  frames.push(child);
};

// Closes every block this row is not part of. Only the blocks that close are looked at.
const closeBlocks = (frames: Frame[], row: SpecRow): void => {
  const at = frames.findLastIndex(
    (frame) => accepts(frame, row) || (frame.kind === 'map' && row.indent > frame.indent),
  );
  const stays = frames[at];
  if (stays && !accepts(stays, row)) {
    throw new SpecError(`unexpected indentation at: ${row.text}`);
  }
  frames.splice(at + 1);
};

const entryRow = (frame: Extract<Frame, { readonly kind: 'map' }>, row: SpecRow): void => {
  const match = /^("[^"]*"|'[^']*'|[^:]+?):(?:\s+(.*))?$/.exec(row.text);
  if (!match) throw new SpecError(`cannot read this line: ${row.text}`);
  const [, name = '', rest] = match;
  const key = String(scalar(name));
  if (rest !== undefined && rest !== '') setField(frame.out, key, inline(rest));
  else frame.waiting.push(key);
};

// "- key: value" starts a map two columns further in.
const itemRow = (frames: Frame[], frame: Extract<Frame, { kind: 'list' }>, row: SpecRow): void => {
  const rest = row.text.slice(2);
  if (!/^[\w"'][^:]*:(\s|$)/.test(rest) || /^[[{]/.test(rest)) {
    frame.out.push(inline(rest));
    return;
  }
  const inner = { indent: row.indent + 2, text: rest };
  const child = openFrame(inner);
  frame.out.push(child.out);
  frames.push(child);
  if (child.kind === 'map') entryRow(child, inner);
};

const readRow = (frames: Frame[], row: SpecRow): void => {
  settleKey(frames, row);
  closeBlocks(frames, row);
  const frame = frames.at(-1);
  if (frame?.kind === 'map') entryRow(frame, row);
  if (frame?.kind === 'list') itemRow(frames, frame, row);
};

// A key at the very end of the file has no value.
const settleLast = (frame: Frame | undefined): void => {
  if (frame?.kind !== 'map') return;
  const key = frame.waiting.pop();
  if (key !== undefined) setField(frame.out, key, null);
};

const readBlocks = (rows: readonly SpecRow[]): unknown => {
  const [first] = rows;
  if (!first) throw new SpecError('the spec is empty');
  const root = openFrame(first);
  const frames: Frame[] = [root];
  // A row that no block takes ends the reading.
  for (const row of rows) {
    if (frames.length === 0) break;
    readRow(frames, row);
  }
  settleLast(frames.at(-1));
  return root.out;
};

export const parseSpec = (text: string): unknown => {
  const clean = text.replace(/\r\n/g, '\n');
  if (!/^\s*[{[]/.test(clean)) return readBlocks(rowsOf(clean));
  try {
    return parseJson(clean);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new SpecError(`the spec is not valid JSON (${why})`, { cause: error });
  }
};
