// The old calls, on the one docker client and stopper of the files here that are not converted yet.
import * as sim from '../../sim/io/index.ts';
import { runEnv } from './session.mjs';

export { compareScreens, describe, judge, normalise } from '../../sim/index.ts';
export { captures, lastCompareFile } from '../../sim/io/index.ts';

export const compareScenario = (name, runs, rules) => sim.compareScenario(name, runs, rules);
export const compare = (root, args, out) => sim.compare(runEnv(root), args, out);
export const simCompare = (root, args, out) => sim.simCompare(runEnv(root), args, out);
