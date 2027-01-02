// Inside an element: its tag, what stands between its tags, and the tag that closes it.
import { FAIL, NOTHING, punct, tokenOf, type At, type Mode, type Step } from './frames';
import { elementOpen } from './scan-code';
import { isSpace, isWordText } from './tokens';

const name = ({ source, atom }: At): Step => {
  const made = { kind: 'word', start: atom.start, end: atom.end, opensValue: false } as const;
  return { emit: [tokenOf(source, made)] };
};

const quote = ({ atom }: At): Step => ({
  push: { mode: 'attribute', start: atom.start, closer: atom.text },
});

const hole = (at: At): Step => ({
  emit: [punct(at)],
  push: { mode: 'code', start: at.atom.start, closer: '}' },
});

const endOfTag = (at: At): Step => {
  const tag = punct(at, false);
  if (at.previous === '/') return { pop: 1, emit: [tag] };
  return { pop: 1, emit: [tag], push: { mode: 'children', start: at.atom.end } };
};

const comment = ({ atom, next }: At): Step => {
  if (next !== '/' && next !== '*') return NOTHING;
  return { push: { mode: next === '/' ? 'line' : 'block', start: atom.start } };
};

const slashInTag = (at: At): Step => (at.next === '>' ? { emit: [punct(at)] } : comment(at));

// A generic type on an element is more than this reads.
const IN_TAG: ReadonlyMap<string, (at: At) => Step> = new Map([
  ['"', quote],
  ["'", quote],
  ['{', hole],
  ['>', endOfTag],
  ['/', slashInTag],
  ['<', () => FAIL],
]);

const inTag = (at: At): Step => {
  const { text } = at.atom;
  if (isSpace(text)) return NOTHING;
  const known = IN_TAG.get(text);
  if (known) return known(at);
  return isWordText(text) ? name(at) : { emit: [punct(at)] };
};

const textBefore = ({ source, atom, frame }: At) => {
  if (atom.start <= frame.start) return [];
  const made = { kind: 'jsx', start: frame.start, end: atom.start, opensValue: false } as const;
  return [tokenOf(source, made)];
};

const inChildren = (at: At): Step => {
  const { text } = at.atom;
  if (text === '{') {
    const { emit = [], ...step } = hole(at);
    return { ...step, emit: [...textBefore(at), ...emit] };
  }
  if (text !== '<') return NOTHING;
  if (at.next === '/') {
    return {
      emit: [...textBefore(at), punct(at)],
      push: { mode: 'closing', start: at.atom.start },
    };
  }
  const { emit = [], ...step } = elementOpen(at);
  return { ...step, emit: [...textBefore(at), ...emit] };
};

// Its `>` ends the closing tag and the element it closes.
const inClosing = (at: At): Step => {
  const { text } = at.atom;
  if (text === '>') return { pop: 2, emit: [punct(at, false)] };
  if (isSpace(text)) return NOTHING;
  return isWordText(text) ? name(at) : { emit: [punct(at)] };
};

export const JSX_MODES = {
  tag: inTag,
  children: inChildren,
  closing: inClosing,
} satisfies Partial<Record<Mode, (at: At) => Step>>;
