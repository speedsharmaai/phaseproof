// The old calls, for the files here that are not converted yet.
import { sentence } from '../../hosts/index.ts';
import { InitRefusal } from '../../sim/index.ts';
import { initSim as init } from '../../sim/io/index.ts';
import { client } from './bound.mjs';

export { InitRefusal, prettyManifest, yamlOf } from '../../sim/index.ts';

export const initSim = (root, args, out) => init({ root, docker: client(root) }, args, out);

// Keeps the old call until the command words the reason itself.
export function simInit(root, args, out) {
  const closed = initSim(root, args, out);
  if (closed) throw new InitRefusal(sentence(closed));
}
