import { gatePhase } from '../../../closing/io';
import { DONE, type Outcome } from '../../outcome';
import { requireActive, type Context } from '../context';
import { closingTools } from './approve';

export const gate = (root: string, args: readonly string[], context: Context): Outcome => {
  const project = { root, current: requireActive(root).phase };
  gatePhase(project, args, closingTools(context));
  return DONE;
};
