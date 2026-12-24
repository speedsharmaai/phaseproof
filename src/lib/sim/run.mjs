// The old calls, for the files here that are not converted yet.
import * as sim from '../../sim/io/index.ts';
import { client, stopper } from './bound.mjs';

export { serviceOf, SimRefusal, WARNING } from '../../sim/index.ts';
export { activeFaults, composeFile, faultFile, markInterrupted } from '../../sim/io/index.ts';

const machine = (root) => ({ root, docker: client(root), stopper: stopper() });

export const containerIds = (root, project) => sim.containerIds(machine(root), project);
export const inspect = (root, list) => sim.inspect(machine(root), list);
export const judgeNow = (root, project, door) => sim.judgeNow(machine(root), project, door);
export const teardown = (root, project) => sim.teardown(machine(root), project);
export const noteAfter = (root, project) => sim.noteAfter(machine(root), project);
export const simDown = (root, out) => sim.simDown(machine(root), out);

// opts.rewrite(model) changes the rendered compose model in place.
export async function simUp(root, out, { rewrite, ...options } = {}) {
  const changed = rewrite && ((model) => (rewrite(model), model));
  return sim.simUp(machine(root), out, { ...options, rewrite: changed });
}

export async function simStatus(root, args, out) {
  sim.simStatus(machine(root), args, out);
}
