// The old calls, for the files here that are not converted yet.
import { judgeSeal as judge } from '../../sim/index.ts';
import { isCleanBind, runProbe as probe } from '../../sim/io/index.ts';
import { client } from './bound.mjs';

export { probeProblems, reasonText } from '../../sim/index.ts';

export const judgeSeal = ({ root, images = {}, volumes = {}, ...inspected }) =>
  judge({ ...inspected, images, volumes, isCleanBind: (source) => Boolean(root) && isCleanBind(root, source) });

export const runProbe = (root, target) => probe(client(root), target);
