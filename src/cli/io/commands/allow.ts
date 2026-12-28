import { refuse } from '../../../closing';
import { addUnionMerge } from '../../../closing/io';
import { padPhase } from '../../../phase';
import { allowProvider, assertWritable, removeProvider } from '../../../phase/io';
import { takeLock } from '../../../reviews/io';
import { DONE, type Outcome } from '../../outcome';
import { requireActive, type Context } from '../context';
import { asRefusal } from '../refusals';

const USAGE = 'usage: phaseproof allow <provider> | phaseproof allow --remove <provider>';

type Wanted = { readonly name: string; readonly isRemoval: boolean };

const wantedFrom = (args: readonly string[]): Wanted => {
  const [first, second, ...extra] = args;
  const isRemoval = first === '--remove';
  const name = isRemoval ? second : first;
  if (extra.length || !name || (!isRemoval && name.startsWith('--'))) refuse(USAGE);
  return { name, isRemoval };
};

const change = (root: string, { name, isRemoval }: Wanted): string => {
  assertWritable(root);
  const release = takeLock(root);
  try {
    return isRemoval ? removeProvider(root, name) : allowProvider(root, name).join('\n');
  } finally {
    release();
  }
};

export const allow = (root: string, args: readonly string[], { say }: Context): Outcome => {
  const { phase } = requireActive(root);
  const wanted = wantedFrom(args);
  padPhase(phase);
  say(asRefusal(() => change(root, wanted)));
  addUnionMerge(root);
  return DONE;
};
