import { approvePhase, type Tools } from '../../../closing/io';
import { hostProblems } from '../../../install/io';
import { signProof } from '../../../sim/io';
import { DONE, type Outcome } from '../../outcome';
import { requireActive, type Context } from '../context';
import { machineOf } from '../engine';

export const closingTools = ({ engine, say }: Context): Tools => ({
  hostProblems,
  signProof: (root: string) => signProof(machineOf(engine, root)),
  out: say,
});

export const approve = (root: string, args: readonly string[], context: Context): Outcome => {
  const project = { root, current: requireActive(root).phase };
  approvePhase(project, args, closingTools(context));
  return DONE;
};
