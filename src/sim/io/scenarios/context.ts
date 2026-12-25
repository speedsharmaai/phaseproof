// What the steps of a scenario work with.
import { renderedArgs } from '../../environment/compose';
import type { DockerResult } from '../../environment/docker-client';
import type { Manifest } from '../../environment/manifest-types';
import type { Captures } from '../../scenarios/fill';
import type { Ends } from '../../scenarios/messages';
import { MAX_BODY, StepFail, type Hide } from '../../scenarios/step-fail';
import type { Machine } from '../environment/machine';
import { projectName } from '../environment/project';
import type { Faults } from './faults';

export type Step = Readonly<Record<string, unknown>>;

export type StepContext = {
  readonly machine: Machine;
  readonly manifest: Manifest;
  // The compose file docker rendered for this run.
  readonly file: string;
  // The host port of each service the door fronts.
  readonly door: Readonly<Record<string, number | string>>;
  readonly secrets: readonly string[];
  // Where what each step saw is kept.
  readonly dir: string;
  readonly hide?: Hide;
  // The step as the file holds it, with its references filled in.
  readonly faults: Omit<Faults, 'apply'> & { readonly apply: (step: Step) => object };
  readonly browser: (
    step: Step,
    at: { readonly scenario: string; readonly label: string },
  ) => Promise<unknown>;
};

export type Playing = StepContext & {
  readonly at: { readonly scenario: string; readonly label: string };
  // Where each topic ended before the first step, by service/topic.
  readonly ends?: Readonly<Record<string, Ends>> | undefined;
};

export type Run = (context: Playing, step: Step, captures: Captures) => Promise<unknown>;

export type Limit = { readonly seconds?: unknown; readonly max?: number };

export type Executed = { readonly exit: number; readonly output: string; readonly error: string };

const MISSING = /executable file not found|no such file or directory: unknown/i;

type ExecCommand = { readonly service: unknown; readonly argv: readonly unknown[] };

const refuseBroken = (
  ran: DockerResult,
  { service, argv }: ExecCommand,
  { seconds, max }: Required<Limit>,
): void => {
  if (ran.cut) {
    const why =
      ran.cut === 'timeout'
        ? `the command did not finish in ${String(seconds)} seconds`
        : `the command printed more than ${max / 1024} KB`;
    throw new StepFail(ran.cut, why);
  }
  if (ran.status === 127 || ran.status === 126 || MISSING.test(ran.stderr)) {
    throw new StepFail(
      'no-tool',
      `${String(argv[0])} is not in the ${String(service)} image, or cannot run there`,
    );
  }
};

// One command inside a service of the simulation.
export const exec = async (
  context: StepContext,
  command: ExecCommand,
  { seconds = 60, max = MAX_BODY }: Limit = {},
): Promise<Executed> => {
  const { root, docker } = context.machine;
  const compose = { root, project: projectName(root) };
  const args = ['exec', '-T', String(command.service), ...command.argv.map(String)];
  const ran = await docker.run(renderedArgs(compose, context.file, args), {
    timeoutMs: Number(seconds) * 1000,
    maxBytes: max,
  });
  refuseBroken(ran, command, { seconds, max });
  return { exit: ran.status, output: ran.stdout, error: ran.stderr };
};
