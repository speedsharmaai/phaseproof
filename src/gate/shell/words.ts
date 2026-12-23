// Reads a command as words, the way a shell would split it, and keeps nothing else: no command
// position, no prefixes. Quotes make one word; `;`, `&&`, `||`, `&`, `|`, parentheses and line
// breaks end a command. `$(...)` and backticks, inside double quotes or outside, are read as a
// command of their own and their words are also counted in the command around them.
import { createCollector, type Collector, type Segment } from './collector';
import { withoutHeredocs } from './heredocs';
import { lexemes } from './lexemes';

const MAX_NEST = 200;

const QUOTE = { none: '', single: "'", double: '"', ansi: "$'" } as const;
type Quote = (typeof QUOTE)[keyof typeof QUOTE];

// The command around a substitution, to go back to when it closes.
type Around = {
  readonly by: '$(' | '`';
  readonly quote: Quote;
  readonly parentheses: number;
  readonly outer: Around | null;
  readonly level: number;
};

type Mode = {
  readonly quote: Quote;
  readonly parentheses: number;
  readonly around: Around | null;
  readonly hasOverflowed: boolean;
};

type Step = (mode: Mode, lexeme: string, into: Collector) => Mode;

const START: Mode = { quote: QUOTE.none, parentheses: 0, around: null, hasOverflowed: false };

const open = (mode: Mode, by: Around['by'], into: Collector): Mode => {
  const level = (mode.around?.level ?? 0) + 1;
  if (level > MAX_NEST) return { ...mode, hasOverflowed: true };
  into.open();
  const { quote, parentheses, around: outer } = mode;
  const around = { by, quote, parentheses, outer, level };
  return { ...mode, quote: QUOTE.none, parentheses: 0, around };
};

const close = (mode: Mode, into: Collector): Mode => {
  if (!mode.around) return mode;
  into.close();
  const { quote, parentheses, outer } = mode.around;
  return { ...mode, quote, parentheses, around: outer };
};

const quoted = (mode: Mode, quote: Quote, into: Collector): Mode => {
  into.add('');
  return { ...mode, quote };
};

// Inside '...' only the closing quote means anything, even after a backslash or a dollar.
const inSingle: Step = (mode, lexeme, into) => {
  const isClosing = lexeme.endsWith("'") && lexeme.length <= 2;
  into.add(isClosing ? lexeme.slice(0, -1) : lexeme);
  return isClosing ? { ...mode, quote: QUOTE.none } : mode;
};

// Inside $'...' a backslash takes the next character as it is.
const inAnsi: Step = (mode, lexeme, into) => {
  if (lexeme.startsWith('\\')) {
    into.add(lexeme.slice(1) || lexeme);
    return mode;
  }
  return inSingle(mode, lexeme, into);
};

// A lone backslash at the very end adds the word "undefined", as it always has. See progress.md.
const escapedInDouble = (lexeme: string): string => {
  if (lexeme === '\\') return `${lexeme.at(1)}`;
  return '"\\$`'.includes(lexeme.slice(1)) ? lexeme.slice(1) : lexeme;
};

const inDouble: Step = (mode, lexeme, into) => {
  if (lexeme === '"') return { ...mode, quote: QUOTE.none };
  into.add(lexeme.startsWith('\\') ? escapedInDouble(lexeme) : lexeme);
  return mode;
};

// A backslash before a line break joins the lines; at the very end it stands for nothing.
const escaped: Step = (mode, lexeme, into) => {
  const next = lexeme.slice(1);
  if (next && next !== '\n') into.add(next);
  return mode;
};

const endCommand =
  (endsPipeline: boolean): Step =>
  (mode, _lexeme, into) => {
    into.endCommand(endsPipeline);
    return mode;
  };

const endWord: Step = (mode, _lexeme, into) => {
  into.endWord();
  return mode;
};

const openParenthesis: Step = (mode, _lexeme, into) => {
  into.endCommand(false);
  return { ...mode, parentheses: mode.parentheses + 1 };
};

const closeParenthesis: Step = (mode, _lexeme, into) => {
  if (mode.parentheses === 0 && mode.around?.by === '$(') return close(mode, into);
  into.endCommand(false);
  return { ...mode, parentheses: Math.max(0, mode.parentheses - 1) };
};

const UNQUOTED: ReadonlyMap<string, Step> = new Map<string, Step>([
  ["$'", (mode, _lexeme, into) => quoted(mode, QUOTE.ansi, into)],
  ["'", (mode, _lexeme, into) => quoted(mode, QUOTE.single, into)],
  ['"', (mode, _lexeme, into) => quoted(mode, QUOTE.double, into)],
  [
    '<<<',
    (mode, _lexeme, into) => {
      into.endWord();
      into.feedNextWord();
      return mode;
    },
  ],
  [' ', endWord],
  ['\t', endWord],
  ['<', endWord],
  ['>', endWord],
  ['&', endCommand(true)],
  ['&&', endCommand(true)],
  ['||', endCommand(true)],
  ['|', endCommand(false)],
  [';', endCommand(true)],
  ['\n', endCommand(true)],
  ['(', openParenthesis],
  [')', closeParenthesis],
]);

const unquoted: Step = (mode, lexeme, into) => {
  if (lexeme.startsWith('\\')) return escaped(mode, lexeme, into);
  const step = UNQUOTED.get(lexeme);
  if (step) return step(mode, lexeme, into);
  into.add(lexeme);
  return mode;
};

const BY_QUOTE: Readonly<Record<Quote, Step>> = {
  [QUOTE.none]: unquoted,
  [QUOTE.single]: inSingle,
  [QUOTE.double]: inDouble,
  [QUOTE.ansi]: inAnsi,
};

// Substitutions start and end outside quotes and inside double quotes.
const step: Step = (mode, lexeme, into) => {
  const isLive = mode.quote === QUOTE.none || mode.quote === QUOTE.double;
  if (isLive && lexeme === '$(') return open(mode, '$(', into);
  if (isLive && lexeme === '`') {
    return mode.around?.by === '`' ? close(mode, into) : open(mode, '`', into);
  }
  return BY_QUOTE[mode.quote](mode, lexeme, into);
};

export type Reading = { readonly segments: Segment[]; readonly hasOverflowed: boolean };

export const readWords = (text: string): Reading => {
  const into = createCollector();
  const last = lexemes(withoutHeredocs(text)).reduce(
    (mode, lexeme) => step(mode, lexeme, into),
    START,
  );
  return { segments: into.finish(), hasOverflowed: last.hasOverflowed };
};
