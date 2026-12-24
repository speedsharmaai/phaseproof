// Puts pieces of text together into words, words into commands and commands into pipelines.

// Marks a word that was handed to a command with `<<<`.
export const HERE = '\u0001';

// The commands of each pipeline, each a list of words, in the order they ended.
export type Pipelines = readonly (readonly (readonly string[])[])[];

export type Collector = {
  readonly add: (text: string) => void;
  readonly endWord: () => void;
  // The next word to be completed takes the mark, in whichever command that is.
  readonly feedNextWord: () => void;
  readonly endCommand: (endsPipeline: boolean) => void;
  // A substitution is a command of its own inside another one.
  readonly open: () => void;
  readonly close: () => void;
  readonly finish: () => Pipelines;
};

type Frame = { readonly pieces: string[]; readonly words: string[] };

// Holds the mark from a `<<<` until a word takes it.
type Waiting = Set<typeof HERE>;

const completeWord = ({ pieces, words }: Frame, waiting: Waiting): void => {
  if (!pieces.length) return;
  const mark = waiting.delete(HERE) ? HERE : '';
  words.push(mark + pieces.splice(0).join(''));
};

// Files the words gathered so far as one command, and answers them.
const completeCommand = ({ words }: Frame, pipelines: string[][][]): readonly string[] => {
  const command = words.splice(0);
  if (command.length) pipelines.at(-1)?.push(command);
  return command;
};

export const createCollector = (): Collector => {
  const outer: Frame = { pieces: [], words: [] };
  const frames: Frame[] = [outer];
  const pipelines: string[][][] = [[]];
  const waiting: Waiting = new Set();
  const current = (): Frame => frames.at(-1) ?? outer;
  const endWord = (): void => completeWord(current(), waiting);
  const endCommand = (endsPipeline: boolean): void => {
    endWord();
    completeCommand(current(), pipelines);
    if (endsPipeline) pipelines.push([]);
  };
  // The words of its last command count in the command around it as well.
  const close = (): void => {
    endWord();
    const words = completeCommand(current(), pipelines);
    frames.pop();
    for (const word of words) current().words.push(word);
  };
  return {
    add: (text) => void current().pieces.push(text),
    endWord,
    feedNextWord: () => void waiting.add(HERE),
    endCommand,
    open: () => void frames.push({ pieces: [], words: [] }),
    close,
    // Closes what was left open and answers every pipeline.
    finish: () => {
      while (frames.length > 1) close();
      endCommand(false);
      return pipelines;
    },
  };
};
