// The keys of a { } map.
import { openQuote } from './flow-quoted';
import { addKey, closeCollection, isBlank, SEPARATOR, type Flow, type State } from './flow-state';
import { bad } from './node';

type Key = Extract<State, { readonly at: 'key' }>;

const NOT_A_PAIR = 'a { } entry that is not "key: value"';
const NOT_UNDERSTOOD = 'a key this reader does not understand';
const ENDS_A_KEY: readonly string[] = ['', ',', '[', ']', '{', '}'];

const endKey = (flow: Flow, parts: readonly string[]): State => {
  const key = parts.join('').trim();
  if (!key || /^[?&*!|>%@`]/.test(key) || /["']/.test(key)) bad(flow.line, NOT_UNDERSTOOD);
  if (key === '<<') bad(flow.line, 'a merge key inside a { } map');
  addKey(flow, key);
  return { at: 'value' };
};

export const readEntry = (flow: Flow, state: State, piece: string): State => {
  if (isBlank(piece)) return state;
  if (piece === '}') return closeCollection(flow);
  if (piece === '"' || piece === "'") return openQuote(piece, 'key');
  if (piece === SEPARATOR) return endKey(flow, []);
  if (!piece) return bad(flow.line, 'a { } map that does not end on its line');
  return ENDS_A_KEY.includes(piece) ? bad(flow.line, NOT_A_PAIR) : { at: 'key', parts: [piece] };
};

export const readKey = (flow: Flow, state: Key, piece: string): State => {
  if (piece === SEPARATOR) return endKey(flow, state.parts);
  if (ENDS_A_KEY.includes(piece)) return bad(flow.line, NOT_A_PAIR);
  state.parts.push(piece);
  return state;
};
