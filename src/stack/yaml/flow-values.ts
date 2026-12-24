// The values of a [ ] or { } collection: where one begins, and how far plain text goes.
import { openQuote } from './flow-quoted';
import {
  attachAlias,
  attachScalar,
  closeCollection,
  isBlank,
  openCollection,
  unclosed,
  type Flow,
  type State,
} from './flow-state';
import { bad } from './node';

type Plain = Extract<State, { readonly at: 'plain' }>;
type Alias = Extract<State, { readonly at: 'alias' }>;

export const startValue = (flow: Flow, piece: string): State => {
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

export const readItem = (flow: Flow, state: State, piece: string): State => {
  if (isBlank(piece)) return state;
  if (piece === ']') return closeCollection(flow);
  return piece ? startValue(flow, piece) : bad(flow.line, 'a list that does not end on its line');
};

// In a map, `key:` may be followed by nothing at all.
export const readValue = (flow: Flow, state: State, piece: string): State => {
  if (isBlank(piece)) return state;
  if (piece === ',' || piece === '}') return readNext(flow, attachScalar(flow, ''), piece);
  return startValue(flow, piece);
};

const CLOSERS = { list: ']', map: '}' } as const;
const NOT_SEPARATED = {
  list: 'items in a [ ] list that are not separated by commas',
  map: 'entries in a { } map that are not separated by commas',
} as const;

export const readNext = (flow: Flow, state: State, piece: string): State => {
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

export const readPlain = (flow: Flow, state: Plain, piece: string): State => {
  if (['', ',', '[', ']', '{', '}'].includes(piece)) return endPlain(flow, state.parts, piece);
  state.parts.push(piece);
  return state;
};

export const readAlias = (flow: Flow, state: Alias, piece: string): State => {
  if (isBlank(piece) || ['', ',', ']', '}'].includes(piece)) {
    return readNext(flow, attachAlias(flow, state.parts.join('')), piece);
  }
  state.parts.push(piece);
  return state;
};
