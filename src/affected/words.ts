// Text cut into words, and which of them can be a name. A word is matched whole, so no pattern is
// ever built from one.
import { nfc } from '../kernel';
import { LANGUAGE_WORDS } from './language-words';

const RUN = /[\p{L}\p{M}\p{N}_$\u200C\u200D]{4,}/gu;
const LETTER = /\p{L}/gu;
const MIN_LETTERS = 4;

const runsIn = (line: string): readonly string[] => line.match(RUN) ?? [];

export const isName = (word: string): boolean =>
  !LANGUAGE_WORDS.has(word) && (word.match(LETTER)?.length ?? 0) >= MIN_LETTERS;

export const wordsIn = (text: string): readonly string[] => runsIn(nfc(text));

// The wanted words of a file, each with the first line that has it.
export const firstLines = (
  text: string,
  isWanted: (word: string) => boolean,
): ReadonlyMap<string, number> => {
  const found = new Map<string, number>();
  for (const [at, line] of nfc(text).split('\n').entries()) {
    for (const word of runsIn(line)) {
      if (!found.has(word) && isWanted(word)) found.set(word, at + 1);
    }
  }
  return found;
};
