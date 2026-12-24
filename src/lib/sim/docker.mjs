// The old calls, for the files here that are not converted yet.
import { runProgram as run } from '../../sim/io/index.ts';
import { client, stopper } from './bound.mjs';

export { DockerError, tail } from '../../sim/index.ts';
export { KILL_AFTER_MS, SETTLE_AFTER_EXIT_MS } from '../../sim/io/index.ts';
export { useDocker, usePinnedProgram } from './bound.mjs';

const inMs = ({ timeout, ...rest } = {}) => ({ ...rest, ...(timeout === undefined ? {} : { timeoutMs: timeout }) });

export const dockerProgram = (root) => client(root).program();
export const dockerSync = (root, args, { timeout } = {}) => client(root).sync(args, timeout);
export const dockerRun = (root, args, options) => client(root).run(args, inMs(options));
export const runProgram = (path, args, options = {}) => run(path, args, { signal: stopper().signal(), ...inMs(options) });
