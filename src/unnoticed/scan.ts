// A file as tokens. Null where the scanner cannot be sure that it read the file right.
import { FAIL, type At, type Frame, type Mode, type Step } from './frames';
import { inCode } from './scan-code';
import { JSX_MODES } from './scan-jsx';
import { LITERAL_MODES } from './scan-literals';
import { atomsOf, type Atom, type Token } from './tokens';

const HANDLERS: Readonly<Record<Mode, (at: At) => Step>> = {
  code: inCode,
  ...LITERAL_MODES,
  ...JSX_MODES,
};

// A template goes on at the `}` of its hole, and the text of an element after what stood in it.
const resumed = (frame: Frame, atom: Atom): Frame => {
  if (frame.mode === 'template') return { ...frame, start: atom.start };
  return frame.mode === 'children' ? { ...frame, start: atom.end } : frame;
};

const apply = (frames: Frame[], { pop, push }: Step, atom: Atom): void => {
  if (pop) {
    frames.splice(-pop);
    const top = frames.pop();
    if (top) frames.push(resumed(top, atom));
  }
  if (push) frames.push(push);
};

const withNewlines = (source: string, tokens: readonly Token[]): readonly Token[] =>
  tokens.map((token, at) => {
    const from = tokens[at - 1]?.end ?? 0;
    return { ...token, isAfterNewline: at === 0 || source.slice(from, token.start).includes('\n') };
  });

const isClosed = (frames: readonly Frame[]): boolean =>
  frames.slice(1).every(({ mode }) => mode === 'line');

type Reading = {
  readonly source: string;
  readonly atoms: readonly Atom[];
  readonly hasJsx: boolean;
};

const stepAt = (
  { source, atoms, hasJsx }: Reading,
  index: number,
  { frame, last }: Pick<At, 'frame' | 'last'>,
): Step => {
  const atom = atoms[index];
  if (!atom) return FAIL;
  const previous = atoms[index - 1]?.text ?? '';
  const next = atoms[index + 1]?.text ?? '';
  return HANDLERS[frame.mode]({ source, atom, previous, next, last, frame, hasJsx });
};

export const scan = (source: string, hasJsx: boolean): readonly Token[] | null => {
  const reading = { source, atoms: atomsOf(source), hasJsx };
  const frames: Frame[] = [{ mode: 'code', start: 0 }];
  const tokens: Token[] = [];
  for (const [index, atom] of reading.atoms.entries()) {
    const frame = frames.at(-1);
    const step = frame ? stepAt(reading, index, { frame, last: tokens.at(-1) }) : FAIL;
    if (step.isFail) return null;
    for (const token of step.emit ?? []) tokens.push(token);
    apply(frames, step, atom);
  }
  return isClosed(frames) ? withNewlines(source, tokens) : null;
};

export const hasJsxIn = (path: string): boolean => !/\.[cm]?ts$/.test(path);
