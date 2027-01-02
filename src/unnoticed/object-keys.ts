// The names of the keys of an object that is exported.
import { formEntry, nameEntry, wordEntries, type Entries } from './entries';
import { past, type Shape } from './shape';

const MODIFIERS: ReadonlySet<string> = new Set(['get', 'set', 'async', '*', 'static']);
const ENDS_KEY: ReadonlySet<string> = new Set([':', ',', '(', '}', '=']);

// The first token of each member.
const members = (shape: Shape, open: number): readonly number[] => {
  const close = shape.partner(open);
  const visit = [open + 1];
  const found: number[] = open + 1 < close ? [open + 1] : [];
  for (const at of visit) {
    if (at >= close) break;
    if (shape.text(at) === ',' && at + 1 < close) found.push(at + 1);
    visit.push(past(shape, at));
  }
  return found;
};

const keyAt = (shape: Shape, first: number): number =>
  MODIFIERS.has(shape.text(first)) && !ENDS_KEY.has(shape.text(first + 1))
    ? keyAt(shape, first + 1)
    : first;

export const objectEntries = (shape: Shape, open: number): Entries => {
  const keys = members(shape, open).map((first) => keyAt(shape, first));
  const isHidden = keys.some((key) => ['...', '['].includes(shape.text(key)));
  const names = isHidden
    ? wordEntries(shape.tokens.slice(open, shape.partner(open)))
    : keys.map((key) => nameEntry(shape.text(key).replace(/^(["'])(.*)\1$/, '$2')));
  return [formEntry('object'), ...names];
};
