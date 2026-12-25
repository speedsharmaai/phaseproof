// The old calls, as the tests make them.
import { driftLines as lines } from '../../../../src/sim/index.ts';
import { keepCalls as keep } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';
import { stopper } from './signals.mjs';

export { differences, keptCall, normalise } from '../../../../src/sim/index.ts';
export { simDrift } from '../../../../src/sim/io/index.ts';

export const driftLines = (scenario, api, sealed, online, noise) => lines({ scenario, api, sealed, online }, noise);

export const keepCalls = (ctx, scenario) =>
  keep({ machine: { root: ctx.root, docker: client(ctx.root), stopper: stopper() }, manifest: ctx.manifest, file: ctx.file, dir: ctx.dir, secrets: ctx.secrets ?? [] }, scenario);
