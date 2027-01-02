// Code: at the top, inside brackets, and inside the holes of templates and elements.
import { FAIL, NOTHING, punct, tokenOf, type At, type Frame, type Step } from './frames';
import { isSpace, isWordText, opensValueAfter, wordOpensValue, type Token } from './tokens';

const CONTROL: ReadonlySet<string> = new Set(['if', 'while', 'for', 'with']);
const BEFORE_OBJECT: ReadonlySet<string> = new Set(
  '= ( [ , : ? || && ?? ... return default += -='.split(' '),
);
const CLOSERS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
// `<T,>`, `<T extends X>` and `<T = X>` are not elements, nor is the `<T>(` of a function type.
const GENERIC = /^<\s*(?:[\w$]+\s*(?:,|=|extends\b)|[A-Z]\s*>\s*\()/;

const opensAfter = (open: string, last: Token | undefined): boolean => {
  if (open === '(') return CONTROL.has(last?.text ?? '');
  return open === '{' && !BEFORE_OBJECT.has(last?.text ?? '');
};

const openBracket = (at: At): Step => {
  const { atom, last } = at;
  const closer = CLOSERS[atom.text] ?? '';
  const frame = { mode: 'code', start: atom.start, closer } as const;
  return {
    emit: [punct(at)],
    push: { ...frame, opensAfter: opensAfter(atom.text, last) },
  };
};

const closeBracket = (at: At): Step => {
  const { atom, frame } = at;
  // The `}` that ends a hole in a template is part of the next chunk of it.
  if (atom.text === '}' && frame.closer === '}`') return { pop: 1 };
  if (atom.text !== frame.closer) return FAIL;
  return { pop: 1, emit: [punct(at, frame.opensAfter ?? false)] };
};

const slash = (at: At): Step => {
  const { atom, next, last } = at;
  if (next === '/') return { push: { mode: 'line', start: atom.start } };
  if (next === '*') return { push: { mode: 'block', start: atom.start } };
  return opensValueAfter(last)
    ? { push: { mode: 'regex', start: atom.start } }
    : { emit: [punct(at)] };
};

const isElementStart = ({ source, atom, next, last, hasJsx }: At): boolean =>
  hasJsx &&
  opensValueAfter(last) &&
  (next === '>' || isWordText(next)) &&
  !GENERIC.test(source.slice(atom.start, atom.start + 80));

export const elementOpen = ({ source, atom }: At): Step => ({
  emit: [
    tokenOf(source, {
      kind: 'punct',
      start: atom.start,
      end: atom.end,
      opensValue: false,
      isElement: true,
    }),
  ],
  push: { mode: 'tag', start: atom.start },
});

const quoted =
  (mode: Frame['mode']) =>
  ({ atom }: At): Step => ({ push: { mode, start: atom.start, closer: atom.text } });

const mark = (at: At): Step => {
  // After a value `!`, `++` and `--` end it. Before one they start it.
  const isPostfix = ['!', '++', '--'].includes(at.atom.text) && !opensValueAfter(at.last);
  return { emit: [punct(at, !isPostfix)] };
};

const word = ({ source, atom, last }: At): Step => {
  const opensValue = wordOpensValue(atom.text, last);
  const made = { kind: 'word', start: atom.start, end: atom.end, opensValue } as const;
  return { emit: [tokenOf(source, made)] };
};

// A Map, because `constructor` is a word of the file and a key every object has.
const BY_ATOM: ReadonlyMap<string, (at: At) => Step> = new Map(
  Object.entries({
    '(': openBracket,
    '[': openBracket,
    '{': openBracket,
    ')': closeBracket,
    ']': closeBracket,
    '}': closeBracket,
    '/': slash,
    '"': quoted('string'),
    "'": quoted('string'),
    '`': quoted('template'),
    '<': (at: At) => (isElementStart(at) ? elementOpen(at) : mark(at)),
  }),
);

export const inCode = (at: At): Step => {
  const { text } = at.atom;
  if (isSpace(text)) return NOTHING;
  const known = BY_ATOM.get(text);
  if (known) return known(at);
  if (text.startsWith('#!')) return { emit: [tokenOf(at.source, shebang(at))] };
  return isWordText(text) ? word(at) : mark(at);
};

const shebang = ({ atom }: At) =>
  ({ kind: 'text', start: atom.start, end: atom.end, opensValue: true }) as const;
