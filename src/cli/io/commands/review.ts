import { refuse } from '../../../closing';
import { padPhase } from '../../../phase';
import { runReviews } from '../../../reviews/io';
import { DONE, type Outcome } from '../../outcome';
import { requireActive, type Context } from '../context';
import { toRefusal } from '../refusals';

const USAGE = 'usage: phaseproof review docs|code [--only <provider>] [--outside-only]';

const wantedFrom = (args: readonly string[]) => {
  const at = args.indexOf('--only');
  const [kind] = args.filter((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--only');
  const only = at === -1 ? null : args[at + 1];
  if ((kind !== 'docs' && kind !== 'code') || (only !== null && !only)) refuse(USAGE);
  return { kind, only, outsideOnly: args.includes('--outside-only') };
};

export const review = (
  root: string,
  args: readonly string[],
  { say }: Context,
): Promise<Outcome> => {
  const { phase } = requireActive(root);
  const wanted = { ...wantedFrom(args), phase: padPhase(phase), out: say };
  return runReviews(root, wanted).then(
    () => DONE,
    (error: unknown) => {
      throw toRefusal(error);
    },
  );
};
