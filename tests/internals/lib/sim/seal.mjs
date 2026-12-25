// The old calls, as the tests make them.
import { judgeSeal as judge } from '../../../../src/sim/index.ts';
import { isCleanBind, runProbe as probe } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';

export { probeProblems, reasonText } from '../../../../src/sim/index.ts';

export const judgeSeal = ({ root, images = {}, volumes = {}, ...inspected }) =>
  judge({ ...inspected, images, volumes, isCleanBind: (source) => Boolean(root) && isCleanBind(root, source) });

export const runProbe = (root, target) => probe(client(root), target);
