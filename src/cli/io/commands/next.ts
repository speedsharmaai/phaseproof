import { existsSync } from 'node:fs';
import { refuse } from '../../../closing';
import { writeJson } from '../../../kernel/io';
import { gateFile, padPhase, ppPath } from '../../../phase';
import { printed, type Outcome } from '../../outcome';
import { requireActive } from '../context';

export const next = (root: string): Outcome => {
  const state = requireActive(root);
  if (!existsSync(gateFile(root, state.phase))) {
    refuse(`phase ${state.phase} has not passed its gate`);
  }
  const phase = padPhase(Number(state.phase) + 1);
  writeJson(ppPath(root, 'state.json'), { ...state, phase });
  return printed(
    `now on phase ${phase}. Write its scope and tasks, get them reviewed, then ask the owner to approve.`,
  );
};
