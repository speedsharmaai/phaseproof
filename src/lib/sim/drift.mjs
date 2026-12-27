// The old calls, for the files here that are not converted yet.
import { driftLines as lines } from '../../sim/index.ts';
import { keepCalls as keep } from '../../sim/io/index.ts';
import { client, stopper } from './bound.mjs';

export { differences, keptCall, normalise } from '../../sim/index.ts';
export { simDrift } from '../../sim/io/index.ts';

export const driftLines = (scenario, api, sealed, online, noise) => lines({ scenario, api, sealed, online }, noise);

export const keepCalls = (ctx, scenario) =>
  keep({ machine: { root: ctx.root, docker: client(ctx.root), stopper: stopper() }, manifest: ctx.manifest, file: ctx.file, dir: ctx.dir, secrets: ctx.secrets ?? [] }, scenario);
