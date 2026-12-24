// The readers as they were called: what was found comes back, and problems go into the list
// given, or the first of them is thrown when there is none.
import * as stack from '../../../src/stack/index.ts';

const classic = (read) => (text, problems) => {
  const { value, problems: found } = read(text);
  if (!problems && found.length) throw new stack.Unreadable(found[0]);
  for (const each of found) problems.push(each);
  return value;
};

export const readCompose = classic(stack.readCompose);
export const readComposer = classic(stack.readComposer);
export const readGemfile = classic(stack.readGemfile);
export const readGoMod = classic(stack.readGoMod);
export const readGradle = classic(stack.readGradle);
export const readNpm = classic(stack.readNpm);
export const readPom = classic(stack.readPom);
export const readPyproject = classic(stack.readPyproject);
export const readRequirements = classic(stack.readRequirements);
export const readSpec = classic(stack.readSpec);
export const { readEnv } = stack;
