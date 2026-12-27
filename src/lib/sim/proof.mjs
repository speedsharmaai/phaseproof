// The old calls, on the one docker client of the files here that are not converted yet.
import { dockerIdentity as identity, signProof as sign } from '../../sim/io/index.ts';
import { client, stopper } from './bound.mjs';

export { ProofRefusal } from '../../sim/index.ts';

export const dockerIdentity = (root) => identity(client(root));
export const signProof = (root) => sign({ root, docker: client(root), stopper: stopper() });
