// The old calls, for the files here that are not converted yet.
import { createFaults as create } from '../../sim/io/index.ts';
import { client, stopper } from './bound.mjs';

export { FaultError, MOCK_ACTIONS, SERVICE_ACTIONS } from '../../sim/index.ts';

// ctx: root, manifest, online. The scenario being played is set on it as faults.scenario.
export function createFaults(ctx) {
  const machine = { root: ctx.root, docker: client(ctx.root), stopper: stopper() };
  const { play, playing, ...faults } = create({ machine, manifest: ctx.manifest, online: ctx.online });
  return Object.defineProperty(faults, 'scenario', { enumerable: true, get: playing, set: play });
}
