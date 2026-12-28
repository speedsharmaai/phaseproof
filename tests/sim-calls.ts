// Calls into the simulation as a test makes them: from a folder and a few values, with what the
// function needs built around them. The fake docker comes in with the bench.
import { cutTo as cut, type Inspected, judgeSeal as judge, type Manifest } from '../src/sim';
import {
  createFaults as create,
  isCleanBind,
  keepCalls as keep,
  runScenario,
  type FaultContext,
  type Scenario,
  type StepContext,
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

const stepContext = (context: Context): StepContext => ({
  machine: context.bench.machine(context.root),
  manifest: manifestOf(context.manifest),
  file: context.file ?? '',
  door: context.door ?? {},
  secrets: context.secrets ?? [],
  dir: context.dir,
  ...(context.hide === undefined ? {} : { hide: context.hide }),
  faults: context.faults ?? createFaults(context),
  browser: () => Promise.reject(new Error('this scenario has no browser')),
});

export const playScenario = (
  context: Context,
  name: string,
  scenario: Scenario,
  out: (line: string) => void = () => {},
) => runScenario(stepContext(context), { name, scenario }, out);

export const keepCalls = (context: Context, scenario: string) =>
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
  Partial<Pick<Inspected, 'images' | 'volumes'>> & { readonly root?: string }) =>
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
) => init({ root, docker: bench.docker(root) }, args, out);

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
