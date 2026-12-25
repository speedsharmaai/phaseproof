import { padPhase } from '../phase';

type Flag = { readonly name: string; readonly value: string };

// The value of each --check and --phase. One with nothing after it, or with an empty text, is left
// out, and whatever follows a flag is its value even when it looks like another flag.
const flagsIn = (args: readonly string[]): Flag[] => {
  const found: Flag[] = [];
  const rest = args.values();
  for (const name of rest) {
    if (name !== '--check' && name !== '--phase') continue;
    const value = rest.next().value;
    if (value) found.push({ name, value });
  }
  return found;
};

export type InitArgs = { readonly checks: readonly string[]; readonly phase: string };

// A phase number that is not one throws, for every --phase, before anything is written.
export const initArgs = (args: readonly string[]): InitArgs => {
  const flags = flagsIn(args);
  const valuesOf = (wanted: string): string[] =>
    flags.filter(({ name }) => name === wanted).map(({ value }) => value);
  const phases = valuesOf('--phase').map(padPhase);
  return { checks: valuesOf('--check'), phase: phases.at(-1) ?? '01' };
};
