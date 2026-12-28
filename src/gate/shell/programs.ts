// What the words of one command mean: which of them run phaseproof or another shell.
import { HERE } from './collector';

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const PREFIXES = new Set(['sudo', 'doas', 'env', 'command', 'exec', 'nohup', 'time', 'nice']);
const DASH_C = /^-(?=[a-z]*$)[a-z]*c/i;

// Everything from the first "#" of the last line. One try per line, however many "#" it has.
const MARK = /(?<!.)([^#\n\r\u2028\u2029]*)#.*$/;

const nameOf = (word: string): string =>
  (word.replace(MARK, '$1').split('/').pop() ?? '')
    .replace(/@[\s\S]*$/, '')
    .replace(/\.(mjs|js|cmd|exe|git)$/i, '')
    .toLowerCase();

export const isPhaseproof = (word: string): boolean => nameOf(word) === 'phaseproof';

export const lastPart = (word: string): string => (word.split('/').pop() ?? '').toLowerCase();

type Seen = { readonly hasShell: boolean; readonly hasEval: boolean };

type Looked = { readonly seen: Seen; readonly script?: string | undefined };

const otherwise = (words: readonly string[], at: number, seen: Seen): Looked => {
  if (seen.hasEval || words[at] !== 'eval') return { seen };
  return { seen: { ...seen, hasEval: true }, script: words.slice(at + 1).join(' ') };
};

// One word: a shell's name, a here-string or a -c handed to one, or eval.
const look = (words: readonly string[], at: number, seen: Seen): Looked => {
  const word = words[at] ?? '';
  if (SHELLS.has(lastPart(word))) return { seen: { ...seen, hasShell: true } };
  if (!seen.hasShell) return otherwise(words, at, seen);
  if (word.startsWith(HERE)) return { seen, script: word.slice(1) };
  if (!DASH_C.test(word)) return otherwise(words, at, seen);
  const script = words[at + 1] === '--' ? words[at + 2] : words[at + 1];
  return { seen: { ...seen, hasShell: false }, script };
};

type Walk = { readonly seen: Seen; readonly scripts: string[] };

const walkOn = (words: readonly string[], at: number, { seen, scripts }: Walk): Walk => {
  const looked = look(words, at, seen);
  if (looked.script !== undefined) scripts.push(looked.script);
  return { seen: looked.seen, scripts };
};

// The scripts the words hand to another shell or to eval, in the order they are read.
export const nestedScripts = (words: readonly string[]): string[] => {
  const start: Walk = { seen: { hasShell: false, hasEval: false }, scripts: [] };
  return words.reduce((walk, _word, at) => walkOn(words, at, walk), start).scripts;
};

const isBeforeShell = (word: string): boolean =>
  PREFIXES.has(lastPart(word)) || word.startsWith('-') || /^\w+=/.test(word);

// A shell reads standard input as its script when it has no -c and no script file
// (`bash`, `bash -s`, `sudo sh`, `env bash`, `command bash`, `exec sh`).
export const readsStdin = (words: readonly string[]): boolean => {
  const at = words.findIndex((word) => SHELLS.has(lastPart(word)));
  if (at === -1 || !words.slice(0, at).every(isBeforeShell)) return false;
  const rest = words.slice(at + 1);
  if (rest.some((word) => DASH_C.test(word))) return false;
  return rest.includes('-s') || rest.every((word) => word.startsWith('-'));
};
