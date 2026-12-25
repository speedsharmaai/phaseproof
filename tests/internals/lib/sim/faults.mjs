// The old calls, as the tests make them.
import { createFaults as create } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';
import { stopper } from './signals.mjs';

export { FaultError, MOCK_ACTIONS, SERVICE_ACTIONS } from '../../../../src/sim/index.ts';

// ctx: root, manifest, online. The scenario being played is set on it as faults.scenario.
export function createFaults(ctx) {
  const machine = { root: ctx.root, docker: client(ctx.root), stopper: stopper() };
  const { play, playing, ...faults } = create({ machine, manifest: ctx.manifest, online: ctx.online });
  return Object.defineProperty(faults, 'scenario', { enumerable: true, get: playing, set: play });
}
