import { refuse } from '../../../closing';
import { field } from '../../../kernel';
import { writeJson } from '../../../kernel/io';
import { ppPath } from '../../../phase';
import { formatStack, type StackMap } from '../../../stack';
import { RootUnreadable, scanStack } from '../../../stack/io';
import { DONE, type Outcome } from '../../outcome';
import type { Context } from '../context';

const scanned = (root: string): StackMap => {
  try {
    return scanStack(root);
  } catch (error) {
    if (error instanceof RootUnreadable) {
      return refuse(`cannot read the project folder ${root} (${error.message})`);
    }
    const why =
      error instanceof RangeError
        ? 'an input was too large or too deeply nested to process'
        : 'an unexpected internal error';
    return refuse(`stack scan failed: ${why}`);
  }
};

export const stack = (root: string, args: readonly string[], { say }: Context): Outcome => {
  if (args.length) refuse('usage: phaseproof stack');
  const found = scanned(root);
  say(formatStack(found));
  try {
    writeJson(ppPath(root, 'stack.json'), found);
  } catch (error) {
    const why = field(error, 'code') ?? field(error, 'message');
    refuse(`the map above was not saved: cannot write .phaseproof/stack.json (${why})`);
  }
  return DONE;
};
