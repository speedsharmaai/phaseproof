import { describe } from '../../../closing';
import { checkResults } from '../../../closing/io';
import { allPassed } from '../../../gate';
import { padPhase } from '../../../phase';
import { printed, printedAndRefused, type Outcome } from '../../outcome';
import { requireActive } from '../context';

export const check = (root: string, args: readonly string[]): Outcome => {
  const { phase: current } = requireActive(root);
  const results = checkResults(root, padPhase(args[0] ?? current));
  const shown = describe(results);
  return allPassed(results) ? printed(shown) : printedAndRefused(shown, 'checks failing');
};
