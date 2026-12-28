// The old calls, on the one docker client and stopper of the tests.
import { BrowserFail, lastChars as last } from '../../../../src/sim/index.ts';
import { browserDiagnostics as diagnose, simPullBrowser as pullCommand } from '../../../../src/sim/io/index.ts';
import { buildImage as build, pullBrowser as pull } from '../../../../src/sim/io/index.ts';
import { referencesFor as copyReferences } from '../../../../src/sim/io/index.ts';
import { runBrowser as run } from '../../../../src/sim/io/index.ts';
import { checkFiles as check } from '../../../../src/sim/io/index.ts';
import { client } from './docker.mjs';
import { stopper } from './signals.mjs';

export { BrowserFail, BROWSER_DIR, browserSpec, DEFAULT_SECONDS, imageRef, PINNED, usesBrowser } from '../../../../src/sim/index.ts';
export { mountProblem } from '../../../../src/sim/index.ts';
export { freeGigabytes } from '../../../../src/sim/io/index.ts';

const machine = (root) => ({ root, docker: client(root), stopper: stopper() });

export const checkFiles = (root, spec) => check(root, spec.version);
export const pullBrowser = (root, spec, out) => pull(machine(root), spec.version, out);
export const buildImage = (root, spec, project) => build(machine(root), spec.version, project);
export const referencesFor = (refs, mode, scenario, step, into) => copyReferences(refs, { mode, scenario, step }, into);
export const lastChars = (ctx, text, max) => last(ctx.hide, text, max);
export const simPullBrowser = (root, args, out) => pullCommand(machine(root), args, out);
export const browserDiagnostics = (root, { node = process.versions.node } = {}) => diagnose(machine(root), { node: String(node) });

export function runBrowser(ctx, step) {
  const { spec, image } = ctx.browser;
  return run(
    {
      machine: machine(ctx.root),
      listed: ctx.manifest.door,
      door: ctx.door,
      dir: ctx.dir,
      spec,
      image,
      references: ctx.refs,
      hide: ctx.hide,
      at: ctx.at,
      nextRun: () => ctx.browser.runs++,
      keep: (entries) => ctx.evidence.push(...entries),
    },
    step,
  );
}
