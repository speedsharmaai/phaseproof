// The scanner is a stack of frames. A handler looks at one atom and says what to do with the stack.
import type { Atom, Kind, Token } from './tokens';

export type Mode =
  | 'code'
  | 'string'
  | 'attribute'
  | 'template'
  | 'regex'
  | 'class'
  | 'line'
  | 'block'
  | 'tag'
  | 'children'
  | 'closing';

export type Frame = {
  readonly mode: Mode;
  // Where the literal or the comment in this frame starts.
  readonly start: number;
  // For code: what closes it. For a string: its quote.
  readonly closer?: string;
  readonly opensAfter?: boolean;
};

export type Step = {
  readonly emit?: readonly Token[];
  readonly pop?: number;
  readonly push?: Frame;
  readonly isFail?: boolean;
};

export type At = {
  readonly source: string;
  readonly atom: Atom;
  readonly previous: string;
  readonly next: string;
  readonly last: Token | undefined;
  readonly frame: Frame;
  readonly hasJsx: boolean;
};

export const NOTHING: Step = {};
export const FAIL: Step = { isFail: true };

type Made = {
  readonly kind: Kind;
  readonly start: number;
  readonly end: number;
  readonly opensValue: boolean;
  readonly isElement?: boolean;
};

export const tokenOf = (source: string, made: Made): Token => ({
  isElement: false,
  ...made,
  text: source.slice(made.start, made.end),
  isAfterNewline: false,
});

export const punct = ({ source, atom }: At, opensValue = true): Token =>
  tokenOf(source, { kind: 'punct', start: atom.start, end: atom.end, opensValue });
