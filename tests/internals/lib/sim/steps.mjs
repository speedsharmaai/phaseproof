// The old calls, on the one docker client and stopper of the tests.
import { cutTo as cut } from '../../../../src/sim/index.ts';
import { runScenario as play } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';
import { stopper } from './signals.mjs';
import { runBrowser } from './browser.mjs';
import { createFaults } from './faults.mjs';

export { fill, getPath, NODE_22, pick, scrub, StepFail } from '../../../../src/sim/index.ts';

export const cutTo = (ctx, text, max) => cut(ctx.hide, text, max);

// ctx: root, manifest, file (the rendered compose file), door ({service: host port}), secrets, dir (where what each step saw is kept).
export async function runScenario(ctx, name, scenario, out = () => {}) {
  ctx.faults ??= createFaults(ctx);
  const { faults } = ctx;
  const context = {
    machine: { root: ctx.root, docker: client(ctx.root), stopper: stopper() },
    manifest: ctx.manifest,
    file: ctx.file,
    door: ctx.door,
    secrets: ctx.secrets ?? [],
    dir: ctx.dir,
    hide: ctx.hide,
    faults: {
      play: (played) => {
        faults.scenario = played;
      },
      apply: (step) => faults.apply(step),
      active: () => faults.active(),
      undoAll: (by) => faults.undoAll(by),
      log: faults.log,
    },
    browser: (step, at) => runBrowser({ ...ctx, at }, step),
  };
  return play(context, { name, scenario }, out);
}
