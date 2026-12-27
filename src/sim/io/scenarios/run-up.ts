// The images a run needs and the simulation started from them.
import { setField } from '../../../kernel';
import { BrowserFail, browserSpec, imageRef, usesBrowser } from '../../browser/spec';
import type { BrowserSpec } from '../../browser/spec';
import { refuse } from '../../environment/refusal';
import type { Fields } from '../../environment/seal-fields';
import type { Image } from '../../scenarios/run-record';
import { buildImage, type BuiltImage } from '../browser/image';
import { checkFiles } from '../browser/test-files';
import type { Machine } from '../environment/machine';
import { simUp, type Simulation } from '../environment/up';
import { rewriteModel, type BeforeImages } from './run-model';
import type { Plan } from './run-plan';
import type { Out } from './run-env';

export type BrowserRun = {
  readonly spec: BrowserSpec;
  // Built for container mode only.
  readonly image: BuiltImage | null;
};

export type Started = {
  readonly up: Simulation;
  readonly built: Readonly<Record<string, Image>>;
};

// The id of each image supplied with --before-image. phaseproof does not pull one.
export const imageIds = (
  machine: Machine,
  supplied: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(supplied).map(([service, image]) => {
      const asked = machine.docker.sync(['image', 'inspect', '--format', '{{.Id}}', image]);
      if (asked.status !== 0 || !asked.stdout.trim()) {
        refuse(
          `the image ${image} for ${service} is not present locally. phaseproof does not pull ` +
            'it: pull or build it first',
        );
      }
      return [service, asked.stdout.trim()];
    }),
  );

const built = async (plan: Plan, spec: BrowserSpec, out: Out): Promise<BuiltImage> => {
  const { machine, project } = plan;
  try {
    checkFiles(machine.root, spec.version);
    out(
      `building the browser image from ${imageRef(spec.version).split('@')[0]} and ` +
        'sim/browser/package-lock.json (the network is on until the simulation is sealed)',
    );
    return await machine.stopper.settle(buildImage(machine, spec.version, project));
  } catch (error) {
    if (error instanceof BrowserFail) return refuse(error.message);
    throw error;
  }
};

export const browserFor = async (plan: Plan, out: Out): Promise<BrowserRun | null> => {
  const spec = browserSpec(plan.manifest);
  if (!spec || !usesBrowser(plan.scenarios)) return null;
  return { spec, image: spec.mode === 'container' ? await built(plan, spec, out) : null };
};

const announce = ({ tag, base, options }: Plan, out: Out): void => {
  if (options.online) {
    out('building and starting the simulation with the network on');
    return;
  }
  const from = options.ref === 'base' ? ` from the base commit ${String(base).slice(0, 12)}` : '';
  out(
    `building and starting the ${tag} simulation${from} (images are built with the network on, ` +
      'then it is sealed)',
  );
};

export const startUp = async (plan: Plan, sources: BeforeImages, out: Out): Promise<Started> => {
  const { machine, runId, options } = plan;
  const { online } = options;
  const held: { built: Readonly<Record<string, Image>> } = { built: {} };
  const rewrite = (model: Fields): Fields => {
    const mine = rewriteModel(plan, sources, model);
    setField(held, 'built', mine.built);
    return online ? online.rewrite(mine.model) : mine.model;
  };
  announce(plan, out);
  const up = await machine.stopper.settle(
    simUp(machine, () => {}, { run: runId, rewrite, online: Boolean(online) }),
  );
  return { up, built: held.built };
};
