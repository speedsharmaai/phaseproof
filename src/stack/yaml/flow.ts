// A [ ] or { } collection on one line: where each value begins, and how far plain text goes.
import type { Anchors } from './anchors';
import {
  attachAlias,
  attachScalar,
  closeCollection,
  closeQuote,
  END,
  isBlank,
  openCollection,
  openQuote,
  readEntry,
  readKey,
  readQuotedPiece,
  SEPARATOR,
  unclosed,
  type Flow,
  type State,
  type Step,
} from './flow-state';
import { bad, type Node } from './node';

// A colon separates where a space, `,`, `}` or nothing follows it. Elsewhere it is ordinary text.
const COLON = /:(?![^ \t,}])/;
const PIECE = /[[\]{},"'\\]|[ \t]+|[^[\]{},"'\\ \t]+/g;

const pieces = (text: string): readonly string[] =>
  text
    .split(COLON)
    .flatMap((part, index) => [...(index ? [SEPARATOR] : []), ...(part.match(PIECE) ?? [])]);

type Plain = Extract<State, { readonly at: 'plain' }>;
type Alias = Extract<State, { readonly at: 'alias' }>;

const startValue = (flow: Flow, piece: string): State => {
  if (piece === '[' || piece === '{') return openCollection(flow, piece);
  if (piece === '"' || piece === "'") return openQuote(piece, 'value');
  if (piece.startsWith('*')) return { at: 'alias', parts: [piece.slice(1)] };
  if (['', ',', ']', '}'].includes(piece)) {
    return bad(flow.line, 'an empty item in a [ ] or { } collection');
  }
  if (/^[&!|>%@`]/.test(piece)) {
    return bad(flow.line, 'an anchor, a tag or block text inside a [ ] or { } collection');
  }
  return { at: 'plain', parts: [piece] };
};

const readItem = (flow: Flow, state: State, piece: string): State => {
  if (isBlank(piece)) return state;
  if (piece === ']') return closeCollection(flow);
  return piece ? startValue(flow, piece) : bad(flow.line, 'a list that does not end on its line');
};

// In a map, `key:` may be followed by nothing at all.
const readValue = (flow: Flow, state: State, piece: string): State => {
  if (isBlank(piece)) return state;
  if (piece === ',' || piece === '}') return readNext(flow, attachScalar(flow, ''), piece);
  return startValue(flow, piece);
};

const CLOSERS = { list: ']', map: '}' } as const;
const NOT_SEPARATED = {
  list: 'items in a [ ] list that are not separated by commas',
  map: 'entries in a { } map that are not separated by commas',
} as const;

const readNext = (flow: Flow, state: State, piece: string): State => {
  const around = flow.open.at(-1);
  if (isBlank(piece) || !around) return state;
  if (piece === ',') return { at: around.kind === 'list' ? 'item' : 'entry' };
  if (piece === CLOSERS[around.kind]) return closeCollection(flow);
  return piece ? bad(flow.line, NOT_SEPARATED[around.kind]) : unclosed(flow);
};

const endPlain = (flow: Flow, parts: readonly string[], piece: string): State => {
  if (piece === '[' || piece === '{') {
    return bad(flow.line, 'a [ ] or { } collection in the middle of text');
  }
  const text = parts.join('').trim();
  if (/:(\s|$)/.test(text)) bad(flow.line, 'a value with ": " in it');
  return readNext(flow, attachScalar(flow, text), piece);
};

const readPlain = (flow: Flow, state: Plain, piece: string): State => {
  if (['', ',', '[', ']', '{', '}'].includes(piece)) return endPlain(flow, state.parts, piece);
  state.parts.push(piece);
  return state;
};

const readAlias = (flow: Flow, state: Alias, piece: string): State => {
  if (isBlank(piece) || ['', ',', ']', '}'].includes(piece)) {
    return readNext(flow, attachAlias(flow, state.parts.join('')), piece);
  }
  state.parts.push(piece);
  return state;
};

// After a quoted key any `:` will do, also one with no space behind it.
const readColon: Step = (flow, state, piece) => {
  if (isBlank(piece)) return state;
  if (piece === SEPARATOR) return { at: 'value' };
  if (!piece.startsWith(':')) return bad(flow.line, 'a { } entry that is not "key: value"');
  const value: State = { at: 'value' };
  return piece === ':' ? value : readValue(flow, value, piece.slice(1));
};

type Closing = Extract<State, { readonly at: 'closing' }>;
type Text = Extract<State, { readonly at: 'plain' | 'alias' | 'key' | 'quoted' | 'closing' }>;
type Between = Exclude<State, Text>;

const readAfterQuote = (flow: Flow, state: Closing, piece: string): State => {
  if (piece !== "'") return step(flow, closeQuote(flow, state.role, state.parts), piece);
  state.parts.push(piece);
  return { at: 'quoted', quote: piece, role: state.role, parts: state.parts, isEscaped: false };
};

const readAfterEnd: Step = (flow, state, piece) =>
  isBlank(piece) || piece === END ? state : bad(flow.line, 'text after a closing bracket');

// The states between the values of a collection.
const between = (flow: Flow, state: Between, piece: string): State => {
  switch (state.at) {
    case 'item':
      return readItem(flow, state, piece);
    case 'entry':
      return readEntry(flow, state, piece);
    case 'value':
      return readValue(flow, state, piece);
    case 'next':
      return readNext(flow, state, piece);
    case 'colon':
      return readColon(flow, state, piece);
    case 'done':
      return readAfterEnd(flow, state, piece);
  }
};

// Inside a key, a value or a quote, which is where a state holds the parts read so far.
const within = (flow: Flow, state: Text, piece: string): State => {
  switch (state.at) {
    case 'plain':
      return readPlain(flow, state, piece);
    case 'alias':
      return readAlias(flow, state, piece);
    case 'key':
      return readKey(flow, state, piece);
    case 'quoted':
      return readQuotedPiece(flow, state, piece);
    case 'closing':
      return readAfterQuote(flow, state, piece);
  }
};

const step = (flow: Flow, state: State, piece: string): State =>
  'parts' in state ? within(flow, state, piece) : between(flow, state, piece);

export const readFlow = (text: string, line: number, anchors: Anchors): Node => {
  const flow: Flow = { line, anchors, open: [] };
  const all = pieces(text);
  // The first piece is the bracket that brought us here.
  const opened = openCollection(flow, all[0] ?? END);
  const read = (state: State, piece: string, index: number): State =>
    index ? step(flow, state, piece) : state;
  const end = step(flow, all.reduce(read, opened), END);
  return end.at === 'done' ? end.node : bad(line, 'a list that does not end on its line');
};
