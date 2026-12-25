import { refuse } from '../../../closing';
import { ReportRefusal } from '../../../proof';
import { proofCommand } from '../../../proof/io';
import { DockerError, ManifestError, SimRefusal } from '../../../sim';
import { DONE, type Outcome } from '../../outcome';
import { requireActive, type Context } from '../context';
import { runEnvOf } from '../engine';

const refusals = [ReportRefusal, ManifestError, SimRefusal, DockerError];

const judged = async (root: string, args: readonly string[], { engine, say }: Context) => {
  try {
    return await proofCommand(runEnvOf(engine, root), args, say);
  } catch (error) {
    if (error instanceof Error && refusals.some((known) => error instanceof known)) {
      return refuse(error.message);
    }
    throw error;
  }
};

export const proof = async (
  root: string,
  args: readonly string[],
  context: Context,
): Promise<Outcome> => {
  requireActive(root);
  const result = await judged(root, args, context);
  if (!result.passed) refuse('the proof did not pass. The report says why');
  return DONE;
};
