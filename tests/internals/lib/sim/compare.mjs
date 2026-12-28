// The old calls, on the one docker client and stopper of the tests.
import * as sim from '../../../../src/sim/io/index.ts';
import { runEnv } from './session.mjs';

export { compareScreens, describe, judge, normalise } from '../../../../src/sim/index.ts';
export { captures, lastCompareFile } from '../../../../src/sim/io/index.ts';

export const compareScenario = (name, runs, rules) => sim.compareScenario(name, runs, rules);
export const compare = (root, args, out) => sim.compare(runEnv(root), args, out);
export const simCompare = (root, args, out) => sim.simCompare(runEnv(root), args, out);
