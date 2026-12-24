// Quoted text inside a [ ] or { } collection, as a value or as a key.
import { addKey, attachScalar, SEPARATOR, type Flow, type Role, type State } from './flow-state';
import { bad } from './node';
import { escaped } from './quoted';

type Quoted = Extract<State, { readonly at: 'quoted' }>;

export const openQuote = (quote: string, role: Role): State => ({
  at: 'quoted',
  quote,
  role,
  parts: [],
  isEscaped: false,
});

export const closeQuote = (flow: Flow, role: Role, parts: readonly string[]): State => {
  if (role === 'value') return attachScalar(flow, parts.join(''));
  addKey(flow, parts.join(''));
  return { at: 'colon' };
};

// Only the character after a backslash is escaped, not the whole piece.
const afterBackslash = (state: Quoted, piece: string): State => {
  state.parts.push(escaped(piece.slice(0, 1)), piece.slice(1));
  return { ...state, isEscaped: false };
};

export const readQuotedPiece = (flow: Flow, state: Quoted, handed: string): State => {
  if (!handed) return bad(flow.line, 'a quote that is never closed');
  const piece = handed === SEPARATOR ? ':' : handed;
  if (state.isEscaped) return afterBackslash(state, piece);
  if (state.quote === '"' && piece === '\\') return { ...state, isEscaped: true };
  if (piece !== state.quote) {
    state.parts.push(piece);
    return state;
  }
  if (state.quote === '"') return closeQuote(flow, state.role, state.parts);
  return { at: 'closing', role: state.role, parts: state.parts };
};
