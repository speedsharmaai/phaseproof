// The list of parts under each result of `unnoticed`.
import { printable } from '../kernel';
import type { SourceFile, Tried, Why } from '../unnoticed';

const CODE_LINES = 3;
const LINE_LENGTH = 120;

const short = (text: string): string => {
  const safe = printable(text.trimEnd());
  return safe.length > LINE_LENGTH ? `${safe.slice(0, LINE_LENGTH)}...` : safe;
};

// Without the blank lines around it and the indent all of it shares.
const block = (given: readonly string[]): readonly string[] => {
  const lines = given.map((line) => line.replaceAll('\t', '  '));
  const first = lines.findIndex((line) => line.trim() !== '');
  if (first < 0) return [];
  const kept = lines.slice(first, lines.findLastIndex((line) => line.trim() !== '') + 1);
  const indent = Math.min(
    ...kept.filter((line) => line.trim() !== '').map((line) => line.search(/\S/)),
  );
  return kept.map((line) => line.slice(indent));
};

const shown = (lines: readonly string[], mark: string): readonly string[] => {
  const more = lines.length > CODE_LINES ? ['...'] : [];
  return [...lines.slice(0, CODE_LINES).map((line) => short(`${mark}${line}`)), ...more];
};

// A part that only took lines out has none of its own, so the removed ones are shown.
const codeOf = (file: SourceFile, part: Tried['part']): readonly string[] => {
  const own = file.current.split(/\r?\n/).slice(part.line - 1, part.endLine);
  const now = part.start === part.end ? [] : block(own);
  return now.length ? shown(now, '') : shown(block(part.replacement.split(/\r?\n/)), '- ');
};

const WHY: Readonly<Record<Why['kind'], string>> = {
  syntax: 'the file does not parse without it',
  'did-not-finish': 'the tests did not finish',
  load: 'the code could not load or compile',
  name: 'a name went missing',
  'export-own': 'undoing it takes an export away',
  'export-other': 'another file lost an export that this may still ask for',
};

// The copy is gone by now, and its long path would push the name of the file off the line.
const IN_COPY = /(?:file:\/{2,3})?[^\s'"(]*[\\/]pp-\w{6}[\\/]+c[\\/]+/g;

const whyWords = (why: Why): string => {
  if (why.kind === 'load' || why.kind === 'name') {
    return `${WHY[why.kind]}: ${short(why.line.replace(IN_COPY, ''))}`;
  }
  return why.kind === 'export-other' ? `${WHY[why.kind]}: ${printable(why.path)}` : WHY[why.kind];
};

export const entryOf = ({ file, part, answer, isQuickOnly }: Tried): string => {
  const mark = isQuickOnly ? '  (seen by the quick tests only)' : '';
  const why = answer.result === 'inconclusive' ? [`    why: ${whyWords(answer.why)}`] : [];
  const code = codeOf(file, part).map((line) => `      ${line}`);
  return [`  ${printable(file.path)}:${part.line}${mark}`, ...why, ...code].join('\n');
};
