// A [ ] or { } value on one line. It is read one piece at a time, and the collections that are
// open are a list, so no line can nest too deeply for the call stack.
import { setField } from '../../kernel';
import { scalar, SpecError } from './spec-value';

const PIECE = /[[\]{},:"'\\]| +|[^[\]{},:"'\\ ]+/g;
const END_OF_VALUE: readonly string[] = [',', ']', '}'];
// The piece that stands for the end of the text.
const END = '';

type Open =
  | { readonly kind: 'list'; readonly out: unknown[] }
  | { readonly kind: 'map'; readonly out: Record<string, unknown>; readonly keys: string[] };

type Role = 'key' | 'value';

type State =
  // `item` and `entry` also accept the bracket that closes their collection.
  | { readonly at: 'waiting'; readonly on: 'item' | 'entry' | 'value' | 'colon' }
  | { readonly at: 'next' | 'done' }
  | { readonly at: 'plain'; readonly role: Role; readonly parts: string[] }
  | {
      readonly at: 'quoted';
      readonly role: Role;
      readonly parts: string[];
      readonly isEscaped: boolean;
    };

type Flow = { readonly open: Open[]; readonly top: unknown[] };

const waiting = (on: 'item' | 'entry' | 'value' | 'colon'): State => ({ at: 'waiting', on });

const isBlank = (piece: string): boolean => piece.startsWith(' ');

const expected = (flow: Flow): State =>
  waiting(flow.open.at(-1)?.kind === 'list' ? 'item' : 'entry');

const deliver = (flow: Flow, value: unknown): State => {
  const around = flow.open.at(-1);
  if (!around) {
    flow.top.push(value);
    return { at: 'done' };
  }
  if (around.kind === 'list') around.out.push(value);
  else setField(around.out, around.keys.pop() ?? '', value);
  return { at: 'next' };
};

const open = (flow: Flow, bracket: string): State => {
  const isList = bracket === '[';
  flow.open.push(isList ? { kind: 'list', out: [] } : { kind: 'map', out: {}, keys: [] });
  return waiting(isList ? 'item' : 'entry');
};

const close = (flow: Flow): State => deliver(flow, flow.open.pop()?.out);

const neverClosed = (flow: Flow): never => {
  const bracket = flow.open.at(-1)?.kind === 'list' ? '[' : '{';
  throw new SpecError(`a ${bracket} that is never closed`);
};

const addKey = (flow: Flow, word: string): State => {
  const around = flow.open.at(-1);
  if (around?.kind === 'map') around.keys.push(String(scalar(word)));
  return waiting('value');
};

const keyThenColon = (flow: Flow, word: string): State => {
  addKey(flow, word);
  return waiting('colon');
};

const startValue = (flow: Flow, piece: string): State => {
  if (isBlank(piece)) return waiting('value');
  if (piece === '[' || piece === '{') return open(flow, piece);
  if (piece === '"' || piece === "'") {
    return { at: 'quoted', role: 'value', parts: [piece], isEscaped: false };
  }
  if (piece === END || END_OF_VALUE.includes(piece)) {
    return step(flow, deliver(flow, scalar('')), piece);
  }
  return { at: 'plain', role: 'value', parts: [piece] };
};

const startItem = (flow: Flow, piece: string): State => {
  if (isBlank(piece)) return waiting('item');
  if (piece === ']') return close(flow);
  if (piece === END) return neverClosed(flow);
  if (piece === '}') throw new SpecError('unexpected text after a value: }');
  return startValue(flow, piece);
};

const startEntry = (flow: Flow, piece: string): State => {
  if (isBlank(piece)) return waiting('entry');
  if (piece === '}') return close(flow);
  if (piece === END) return neverClosed(flow);
  if (piece === '"' || piece === "'") {
    return { at: 'quoted', role: 'key', parts: [piece], isEscaped: false };
  }
  if (piece === ':') return addKey(flow, '');
  return { at: 'plain', role: 'key', parts: [piece] };
};

// After a quoted key one character is passed over, whatever it is.
const passColon = (flow: Flow, piece: string): State => {
  if (piece === END) return startValue(flow, piece);
  return piece.length > 1 ? startValue(flow, piece.slice(1)) : waiting('value');
};

const inPlain = (
  flow: Flow,
  state: Extract<State, { readonly at: 'plain' }>,
  piece: string,
): State => {
  const isKey = state.role === 'key';
  const isOver = piece === END || (isKey ? piece === ':' : END_OF_VALUE.includes(piece));
  if (!isOver) {
    state.parts.push(piece);
    return state;
  }
  const word = state.parts.join('');
  if (!isKey) return step(flow, deliver(flow, scalar(word)), piece);
  const after = addKey(flow, word);
  return piece === END ? step(flow, after, piece) : after;
};

const inQuotes = (
  flow: Flow,
  state: Extract<State, { readonly at: 'quoted' }>,
  piece: string,
): State => {
  const quote = state.parts[0];
  const isOver = piece === END || (!state.isEscaped && piece === quote);
  state.parts.push(piece);
  if (!isOver) {
    const isEscaped = !state.isEscaped && quote === '"' && piece === '\\';
    return { ...state, isEscaped };
  }
  const word = state.parts.join('');
  const after = state.role === 'key' ? keyThenColon(flow, word) : deliver(flow, scalar(word));
  return piece === END ? step(flow, after, piece) : after;
};

const afterValue = (flow: Flow, piece: string): State => {
  if (isBlank(piece)) return { at: 'next' };
  return piece === ',' ? expected(flow) : step(flow, expected(flow), piece);
};

// Nothing of what the state waits for has been read.
const starting = (
  flow: Flow,
  on: Extract<State, { readonly at: 'waiting' }>['on'],
  piece: string,
): State => {
  switch (on) {
    case 'item':
      return startItem(flow, piece);
    case 'entry':
      return startEntry(flow, piece);
    case 'value':
      return startValue(flow, piece);
    case 'colon':
      return passColon(flow, piece);
  }
};

const step = (flow: Flow, state: State, piece: string): State => {
  switch (state.at) {
    case 'waiting':
      return starting(flow, state.on, piece);
    case 'next':
      return afterValue(flow, piece);
    case 'done':
      return state;
    case 'plain':
      return inPlain(flow, state, piece);
    case 'quoted':
      return inQuotes(flow, state, piece);
  }
};

// `text` starts with the bracket that opens it.
export const readFlow = (text: string): unknown => {
  const pieces = text.match(PIECE) ?? [];
  const flow: Flow = { open: [], top: [] };
  const start: State = waiting('value');
  const end = pieces.reduce((state: State, piece, index) => {
    if (state.at === 'done' && !isBlank(piece)) {
      throw new SpecError(`unexpected text after a value: ${pieces.slice(index).join('')}`);
    }
    return step(flow, state, piece);
  }, start);
  step(flow, end, END);
  return flow.top[0];
};
