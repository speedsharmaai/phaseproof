// The owner-only action a command runs, or null. An action counts when a word that is
// `phaseproof` (or a path or package address ending in it) is followed, in the same command, by a
// word that is the action. With xargs the action may come from anywhere in the pipeline, because
// it can arrive on standard input; a quoted string is read again when the stage right after it is
// a shell reading standard input. Past 64 KB the command is not read word by word: it is refused
// when it holds both `phaseproof` and an action word, and allowed otherwise.
import { attempt } from '../../kernel';
import { OWNER_WORDS } from '../owner';
import type { Pipelines } from './collector';
import { nestedScripts, readsStdin, isPhaseproof, lastPart } from './programs';
import { readWords } from './words';

export const MAX_READ = 64 * 1024;
const MAX_DEPTH = 3;

type Search = { readonly actions: readonly string[]; readonly depth: number };

const oversized = (command: string, actions: readonly string[]): string | null => {
  if (!/phaseproof/i.test(command)) return null;
  const isNamed = (action: string): boolean =>
    new RegExp(`(?<!\\w)${action}(?!\\w)`, 'i').test(command);
  return actions.find(isNamed) ?? null;
};

const firstFound = <T>(items: readonly T[], find: (item: T) => string | null): string | null => {
  for (const item of items) {
    const found = find(item);
    if (found) return found;
  }
  return null;
};

const afterPhaseproof = (words: readonly string[], actions: readonly string[]): string | null => {
  const at = words.findIndex(isPhaseproof);
  if (at === -1) return null;
  const hit = words.slice(at + 1).find((word) => actions.includes(word.toLowerCase()));
  return hit?.toLowerCase() ?? null;
};

const inCommand = (words: readonly string[], { actions, depth }: Search): string | null => {
  const direct = afterPhaseproof(words, actions);
  if (direct || depth >= MAX_DEPTH) return direct;
  const deeper = { actions, depth: depth + 1 };
  return firstFound(nestedScripts(words), (script) => read(script, deeper));
};

type Stages = Pipelines[number];

const fedToShell = (stages: Stages, { actions, depth }: Search): string | null => {
  if (depth >= MAX_DEPTH) return null;
  const feeding = stages.filter((_stage, at) => {
    const next = stages[at + 1];
    return next !== undefined && readsStdin(next);
  });
  const deeper = { actions, depth: depth + 1 };
  return firstFound(feeding, (stage) => read(stage.join(' ').replace(/\\[nt]/g, ' '), deeper));
};

const throughXargs = (stages: Stages, actions: readonly string[]): string | null => {
  const words = stages.flat();
  if (!words.some((word) => lastPart(word) === 'xargs') || !words.some(isPhaseproof)) return null;
  const parts = words.flatMap((word) => word.split(/\s+/));
  return parts.find((part) => actions.includes(part.toLowerCase()))?.toLowerCase() ?? null;
};

const read = (command: string, search: Search): string | null => {
  const { actions } = search;
  if (command.length > MAX_READ) return oversized(command, actions);
  const { pipelines, hasOverflowed } = readWords(command);
  if (hasOverflowed) return oversized(command, actions);
  return (
    firstFound(pipelines.flat(), (words) => inCommand(words, search)) ??
    firstFound(pipelines, (stages) => fedToShell(stages, search) ?? throughXargs(stages, actions))
  );
};

export const ownerWord = (
  command: unknown,
  actions: readonly string[] = OWNER_WORDS,
): string | null => {
  const text = String(command ?? '');
  const found = attempt(() => read(text, { actions, depth: 0 }));
  return found.ok ? found.value : oversized(text, actions);
};
