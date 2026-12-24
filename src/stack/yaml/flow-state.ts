// Where the reader of a [ ] or { } collection stands. It is moved on by one piece of text at a
// time, and the collections that are open are a list, so no line can nest them too deep for us.
import { useAlias, type Anchors } from './anchors';
import { bad, listNode, mapNode, type Node } from './node';

const MAX_DEPTH = 8;

export const KIND = { list: 'list', map: 'map' } as const;
type Kind = (typeof KIND)[keyof typeof KIND];

// A collection that is still open. A map has one key more than values while a value is read.
type Open = {
  readonly kind: Kind;
  readonly keys: string[];
  readonly values: Node[];
  readonly seen: Set<string>;
};

export type Flow = { readonly line: number; readonly anchors: Anchors; readonly open: Open[] };

export type Role = 'value' | 'key';

export type State =
  // In a list an item or `]` is expected, in a map a key or `}`, after `key:` a value.
  | { readonly at: 'item' | 'entry' | 'value' | 'next' | 'colon' }
  | { readonly at: 'plain'; readonly parts: string[] }
  | { readonly at: 'alias'; readonly parts: string[] }
  | { readonly at: 'key'; readonly parts: string[] }
  | {
      readonly at: 'quoted';
      readonly quote: string;
      readonly role: Role;
      readonly parts: string[];
      readonly isEscaped: boolean;
    }
  // A single quote was seen inside single quotes: it closes, unless another one follows.
  | { readonly at: 'closing'; readonly role: Role; readonly parts: string[] }
  | { readonly at: 'done'; readonly node: Node };

export type Step = (flow: Flow, state: State, piece: string) => State;

// The piece that stands for the end of the text.
export const END = '';

// How a `:` that separates a key from its value is handed on. No other piece holds a space after
// anything but spaces.
export const SEPARATOR = ': ';

// A run of blanks is a piece of its own, and no other piece starts with one.
export const isBlank = (piece: string): boolean => piece.startsWith(' ') || piece.startsWith('\t');

const WHAT: Readonly<Record<Kind, string>> = { list: 'a list', map: 'a { } map' };

export const unclosed = (flow: Flow): never => {
  const kind = flow.open.at(-1)?.kind ?? KIND.list;
  return bad(flow.line, `${WHAT[kind]} that does not end on its line`);
};

export const openCollection = (flow: Flow, bracket: string): State => {
  if (flow.open.length >= MAX_DEPTH) bad(flow.line, 'a [ ] or { } collection nested too deeply');
  const kind = bracket === '[' ? KIND.list : KIND.map;
  flow.open.push({ kind, keys: [], values: [], seen: new Set() });
  return { at: kind === KIND.list ? 'item' : 'entry' };
};

const addValue = ({ line }: Flow, { kind, keys, values, seen }: Open, node: Node): void => {
  if (kind === KIND.map) {
    const key = keys[values.length] ?? '';
    if (seen.has(key)) bad(line, 'a key that appears twice');
    seen.add(key);
  }
  values.push(node);
};

// Hands a finished node to the collection around it.
export const attach = (flow: Flow, node: Node): State => {
  const around = flow.open.at(-1);
  if (!around) return { at: 'done', node };
  addValue(flow, around, node);
  return { at: 'next' };
};

const finished = (line: number, { kind, keys, values }: Open): Node =>
  kind === KIND.list
    ? listNode(line, values)
    : mapNode(
        line,
        values.map((each, index) => ({ key: keys[index] ?? '', line, value: each })),
      );

export const closeCollection = (flow: Flow): State => {
  const closed = flow.open.pop();
  return closed ? attach(flow, finished(flow.line, closed)) : unclosed(flow);
};

export const addKey = (flow: Flow, key: string): void => void flow.open.at(-1)?.keys.push(key);

export const attachScalar = (flow: Flow, scalar: string): State =>
  attach(flow, { line: flow.line, scalar });

export const attachAlias = (flow: Flow, name: string): State =>
  attach(flow, useAlias(flow.anchors, { name, line: flow.line, isQuiet: false }));
