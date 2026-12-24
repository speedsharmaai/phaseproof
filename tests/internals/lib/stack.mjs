// The scanner as it was called: the counts went into an object the caller passed.
import { surveyStack } from '../../../src/stack/io/index.ts';

export { canon, decode, formatStack, pythonImports } from '../../../src/stack/index.ts';
export { staleStack } from '../../../src/stack/io/index.ts';

export const scanStack = (root, { stats = {} } = {}) => {
  const { stack, filesRead } = surveyStack(root);
  // One source file at a time is held.
  Object.assign(stats, { filesRead, peakHeld: filesRead ? 1 : 0 });
  return stack;
};
