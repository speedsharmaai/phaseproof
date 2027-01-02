// Inside a string, a template, a regular expression or a comment.
import { FAIL, NOTHING, tokenOf, type At, type Mode, type Step } from './frames';
import { isNewline } from './tokens';

const literal = ({ source, atom, frame }: At): Step => ({
  pop: 1,
  emit: [tokenOf(source, { kind: 'text', start: frame.start, end: atom.end, opensValue: false })],
});

const inString = (at: At): Step => {
  if (at.atom.text === at.frame.closer) return literal(at);
  if (!isNewline(at.atom.text)) return NOTHING;
  // A backslash before the end of a line carries the string on.
  return at.previous === '\\' ? NOTHING : FAIL;
};

const inAttribute = (at: At): Step => (at.atom.text === at.frame.closer ? literal(at) : NOTHING);

const inTemplate = (at: At): Step => {
  const { source, atom, previous, frame } = at;
  if (atom.text === '`') return literal(at);
  const isHole = atom.text === '{' && previous.endsWith('$') && !previous.startsWith('\\');
  if (!isHole) return NOTHING;
  const chunk = { kind: 'text', start: frame.start, end: atom.end, opensValue: true } as const;
  return { emit: [tokenOf(source, chunk)], push: { mode: 'code', start: atom.end, closer: '}`' } };
};

const inRegex = (at: At): Step => {
  const { text, start } = at.atom;
  if (text === '/') return literal(at);
  if (text === '[') return { push: { mode: 'class', start } };
  return isNewline(text) ? FAIL : NOTHING;
};

const inClass = ({ atom }: At): Step => {
  if (atom.text === ']') return { pop: 1 };
  return isNewline(atom.text) ? FAIL : NOTHING;
};

const inLine = ({ atom }: At): Step => (isNewline(atom.text) ? { pop: 1 } : NOTHING);

const inBlock = ({ atom, previous, frame }: At): Step => {
  const isEnd = atom.text === '/' && previous.endsWith('*') && atom.start >= frame.start + 3;
  return isEnd ? { pop: 1 } : NOTHING;
};

export const LITERAL_MODES = {
  string: inString,
  attribute: inAttribute,
  template: inTemplate,
  regex: inRegex,
  class: inClass,
  line: inLine,
  block: inBlock,
} satisfies Partial<Record<Mode, (at: At) => Step>>;
