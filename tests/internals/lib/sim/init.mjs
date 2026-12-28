// The old calls, as the tests make them.
import { sentence } from '../../../../src/hosts/index.ts';
import { InitRefusal } from '../../../../src/sim/index.ts';
import { initSim as init } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';

export { InitRefusal, prettyManifest, yamlOf } from '../../../../src/sim/index.ts';

export const initSim = (root, args, out) => init({ root, docker: client(root) }, args, out);

// Keeps the old call until the command words the reason itself.
export function simInit(root, args, out) {
  const closed = initSim(root, args, out);
  if (closed) throw new InitRefusal(sentence(closed));
}
