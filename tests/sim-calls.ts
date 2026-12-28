// Calls into the simulation as a test makes them: from a folder and a few values, with what the
// function needs built around them. The fake docker comes in with the bench.
import assert from 'node:assert/strict';
import { type Inspected, judgeSeal as judge, type Manifest } from '../src/sim';
import {
  createFaults as create,
  createStopper,
  isCleanBind,
  keepCalls as keep,
  runScenario,
  type Docker,
  type FaultContext,
  type Machine,
  type Played,
  type Scenario,
  type StepContext,
  type Stopper,
} from '../src/sim/io';
import { sentence } from '../src/hosts';
import { InitRefusal } from '../src/sim';
import { initSim as init } from '../src/sim/io';
import type { Bench } from './bench';

export const manifestOf = (parts: Partial<Manifest>): Manifest => ({
  version: 1,
  name: 'test',
  services: {},
  door: {},
  ...parts,
});

// A docker client that answers only what the test says it is asked.
export const dockerWith = (parts: Partial<Docker>): Docker => ({
  program: () => 'docker',
  sync: (args) => assert.fail(`docker was asked at once: ${args.join(' ')}`),
  run: (args) => assert.fail(`docker was run: ${args.join(' ')}`),
  ...parts,
});

export const machineWith = (
  root: string,
  docker: Partial<Docker>,
  stopper: Partial<Stopper> = {},
): Machine => ({
  root,
  docker: dockerWith(docker),
  stopper: { ...createStopper(() => {}), ...stopper },
});

export type Context = {
  readonly bench: Bench;
  readonly root: string;
  readonly manifest: Partial<Manifest>;
  readonly dir: string;
  readonly file?: string;
  readonly door?: StepContext['door'];
  readonly secrets?: readonly string[];
  readonly hide?: StepContext['hide'];
  readonly online?: boolean;
  readonly faults?: ReturnType<typeof create>;
};

export const createFaults = (context: Context): ReturnType<typeof create> => {
  const aimed: FaultContext = {
    machine: context.bench.machine(context.root),
    manifest: manifestOf(context.manifest),
    ...(context.online === undefined ? {} : { online: context.online }),
  };
  return create(aimed);
};

type Create = ReturnType<typeof create>;

const isFaultStep = (step: object): step is Parameters<Create['apply']>[0] =>
  'action' in step &&
  typeof step.action === 'string' &&
  (!('api' in step) || step.api === undefined || typeof step.api === 'string');

// A scenario hands its steps over as the file holds them, so the action is looked at first.
const faultsFor = (faults: Create): StepContext['faults'] => ({
  ...faults,
  apply: (step) => {
    if (!isFaultStep(step)) throw new TypeError('the fault step names no action');
    return faults.apply(step);
  },
});

export const stepContext = (context: Context): StepContext => ({
  machine: context.bench.machine(context.root),
  manifest: manifestOf(context.manifest),
  file: context.file ?? '',
  door: context.door ?? {},
  secrets: context.secrets ?? [],
  dir: context.dir,
  ...(context.hide === undefined ? {} : { hide: context.hide }),
  faults: faultsFor(context.faults ?? createFaults(context)),
  browser: () => Promise.reject(new Error('this scenario has no browser')),
});

export const playScenario = (
  context: Context,
  name: string,
  scenario: Scenario,
  out: (line: string) => void = () => {},
): Promise<Played> => runScenario(stepContext(context), { name, scenario }, out);

export const keepCalls = (context: Context, scenario: string): ReturnType<typeof keep> =>
  keep(
    {
      machine: context.bench.machine(context.root),
      manifest: manifestOf(context.manifest),
      file: context.file ?? '',
      dir: context.dir,
      secrets: context.secrets ?? [],
    },
    scenario,
  );

export const judgeSeal = ({
  root,
  images = {},
  volumes = {},
  ...inspected
}: Omit<Inspected, 'images' | 'volumes' | 'isCleanBind'> &
  Partial<Pick<Inspected, 'images' | 'volumes'>> & { readonly root?: string }): ReturnType<
  typeof judge
> =>
  judge({
    ...inspected,
    images,
    volumes,
    isCleanBind: (source) => Boolean(root) && isCleanBind(String(root), source),
  });

export const initSim = (
  bench: Bench,
  root: string,
  args: readonly string[],
  out: (line: string) => void,
): ReturnType<typeof init> => init({ root, docker: bench.docker(root) }, args, out);

// The refusal in words, as the command prints it.
export const simInit = (
  bench: Bench,
  root: string,
  args: readonly string[],
  out: (line: string) => void,
): void => {
  const closed = initSim(bench, root, args, out);
  if (closed) throw new InitRefusal(sentence(closed));
};
