// The scanner and the manifest readers, in the shape a list of cases reads best.
import { Unreadable } from '../src/stack';
import type { Read } from '../src/stack/readers/read';
import { surveyStack } from '../src/stack/io';

export type ScanStats = { readonly filesRead?: number; readonly peakHeld?: number };

export const scanStack = (root: string, { stats = {} }: { readonly stats?: ScanStats } = {}) => {
  const { stack, filesRead } = surveyStack(root);
  // One source file at a time is held.
  Object.assign(stats, { filesRead, peakHeld: filesRead ? 1 : 0 });
  return stack;
};

// What was found comes back; problems go into the list given, or the first of them is thrown
// when there is none.
export const reading =
  <T>(read: (text: string) => Read<T>) =>
  (text: string, problems?: string[]): T => {
    const { value, problems: found } = read(text);
    const [first] = found;
    if (!problems && first !== undefined) throw new Unreadable(first);
    problems?.push(...found);
    return value;
  };
