// Puts pieces of text together into words, and words into the commands they belong to.

// Marks a word that was handed to a command with `<<<`.
export const HERE = '\u0001';

export type Segment = { readonly words: readonly string[]; readonly pipeline: number };

type Frame = { readonly pieces: string[]; readonly words: string[] };

const BREAK = 'pipeline break';

const numbered = (log: readonly (readonly string[] | typeof BREAK)[]): Segment[] => {
  const breaks: (typeof BREAK)[] = [];
  return log.flatMap((entry) => {
    if (entry !== BREAK) return [{ words: entry, pipeline: breaks.length }];
    breaks.push(entry);
    return [];
  });
};

export type Collector = {
  readonly add: (text: string) => void;
  readonly endWord: () => void;
  readonly feedNextWord: () => void;
  readonly endCommand: (endsPipeline: boolean) => void;
  // A substitution is a command of its own inside another one.
  readonly open: () => void;
  readonly close: () => void;
  readonly finish: () => Segment[];
};

type Marks = Set<typeof HERE>;

type Log = (readonly string[] | typeof BREAK)[];

const completeWord = ({ pieces, words }: Frame, marks: Marks): void => {
  if (!pieces.length) return;
  const word = pieces.splice(0).join('');
  words.push(marks.delete(HERE) ? HERE + word : word);
};

// Files the words gathered so far as one command, and answers them.
const completeCommand = ({ words }: Frame, log: Log): readonly string[] => {
  const command = words.splice(0);
  if (command.length) log.push(command);
  return command;
};

export const createCollector = (): Collector => {
  const outer: Frame = { pieces: [], words: [] };
  const frames: Frame[] = [outer];
  const log: Log = [];
  const marks: Marks = new Set();
  const current = (): Frame => frames.at(-1) ?? outer;
  const endWord = (): void => completeWord(current(), marks);
  const endCommand = (endsPipeline: boolean): void => {
    endWord();
    completeCommand(current(), log);
    if (endsPipeline) log.push(BREAK);
  };
  // The words of its last command count in the command around it as well.
  const close = (): void => {
    endWord();
    const words = completeCommand(current(), log);
    frames.pop();
    for (const word of words) current().words.push(word);
  };
  return {
    add: (text) => void current().pieces.push(text),
    endWord,
    feedNextWord: () => void marks.add(HERE),
    endCommand,
    open: () => void frames.push({ pieces: [], words: [] }),
    close,
    // Closes what was left open and answers every command.
    finish: () => {
      while (frames.length > 1) close();
      endCommand(false);
      return numbered(log);
    },
  };
};
