// The old calls, on the one docker client and stopper of the files here that are not converted yet.
import * as sim from '../../sim/io/index.ts';
import { parseRunArgs as parse } from '../../sim/index.ts';
import { collectSecrets } from '../proof/redact.mjs';
import { client, stopper } from './bound.mjs';

export { summary } from '../../sim/index.ts';
export { addWorktree, WARM_MS, WARM_TRIES } from '../../sim/io/index.ts';
export { cacheDir as CACHE, runsDir as RUNS } from '../../sim/io/index.ts';

const env = (root) => ({
  root,
  stopper: stopper(),
  docker: (signed) => client(root, signed),
  secretsOf: (at, sources) => collectSecrets(at, sources).secrets,
});

export const guarded = (cleanup) => stopper().on('worktree', cleanup);
export const parseRunArgs = (args) => parse(args);
export const load = (root, names) => sim.loadRun(root, names);
export const warmMocks = (root, manifest, compose, out) => sim.warmMocks({ machine: { root, docker: client(root), stopper: stopper() }, manifest, compose }, out);

// The old calls hand over a rewrite that changes the model in place.
export function runOnce(root, { online, ...options }, out) {
  const changed = online && { ...online, rewrite: (model) => (online.rewrite(model), model) };
  return sim.runOnce(env(root), { ...options, online: changed }, out);
}

export const simRun = (root, args, out, io) => sim.simRun(env(root), { args, out, io });
export { env as runEnv };
