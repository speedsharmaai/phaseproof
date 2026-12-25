// The old calls, on the one docker client of the tests.
import { dockerIdentity as identity, signProof as sign } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';
import { stopper } from './signals.mjs';

export { ProofRefusal } from '../../../../src/sim/index.ts';

export const dockerIdentity = (root) => identity(client(root));
export const signProof = (root) => sign({ root, docker: client(root), stopper: stopper() });
