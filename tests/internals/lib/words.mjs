import { readWords } from '../../../src/gate/shell/words.ts';

export { ownerWord } from '../../../src/gate/index.ts';

// As the reader answered before: the list of commands, marked when it gave up on nesting.
export const words = (text) => {
  const { pipelines, hasOverflowed } = readWords(String(text ?? ''));
  const segments = pipelines.flatMap((commands, pipeline) =>
    commands.map((words) => ({ words, pipeline })),
  );
  return Object.assign(segments, { overflow: hasOverflowed });
};
