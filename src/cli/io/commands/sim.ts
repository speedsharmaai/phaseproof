// `sim`: the steps of the simulation, each handed the docker client and the stopper.
import { refuse } from '../../../closing';
import { sentence } from '../../../hosts';
import { DockerError, InitRefusal, SimRefusal } from '../../../sim';
import * as simulation from '../../../sim/io';
import { DONE, type Outcome } from '../../outcome';
import { requireActive, type Context } from '../context';
import { machineOf, runEnvOf } from '../engine';

const USAGE =
  'usage: phaseproof sim init | up | down | status [--calls <api>] | run [--ref base|head] [--before-image <service>=<image>] [scenario...] | compare [--before-image <service>=<image>] [scenario...] | drift | pull-browser [--check]. The owner alone types: sim up --online, sim run --online [scenario...]';

type Asked = { readonly root: string; readonly rest: readonly string[]; readonly context: Context };
type Step = (asked: Asked) => unknown;

const machine = ({ root, context }: Asked): simulation.Machine => machineOf(context.engine, root);

const init: Step = ({ root, rest, context }) => {
  const docker = context.engine.docker(root, null);
  const closed = simulation.initSim({ root, docker }, rest, context.say);
  if (closed) refuse(sentence(closed));
};

const up: Step = async (asked) => {
  const { root, rest, context } = asked;
  const online = rest.length
    ? {
        online: true,
        rewrite: (await simulation.onlineSetup(root, context.say, context.io)).rewrite,
      }
    : {};
  return simulation.simUp(machine(asked), context.say, online);
};

const STEPS: Readonly<Record<string, Step>> = {
  init,
  up,
  down: (asked) => simulation.simDown(machine(asked), asked.context.say),
  status: (asked) => simulation.simStatus(machine(asked), asked.rest, asked.context.say),
  run: ({ root, rest, context: { engine, say, io } }) =>
    simulation.simRun(runEnvOf(engine, root), { args: rest, out: say, io }),
  compare: ({ root, rest, context }) =>
    simulation.simCompare(runEnvOf(context.engine, root), rest, context.say),
  drift: ({ root, rest, context }) => simulation.simDrift(root, rest, context.say),
  'pull-browser': (asked) =>
    simulation.simPullBrowser(machine(asked), asked.rest, asked.context.say),
};

const isWrong = (sub: string, rest: readonly string[]): boolean => {
  if ((sub === 'down' || sub === 'drift') && rest.length) return true;
  return sub === 'up' && rest.length > 0 && (rest.length > 1 || rest[0] !== '--online');
};

const refusals = [InitRefusal, SimRefusal, DockerError];

export const sim = async (
  root: string,
  args: readonly string[],
  context: Context,
): Promise<Outcome> => {
  requireActive(root);
  const [sub = '', ...rest] = args;
  const step = Object.hasOwn(STEPS, sub) ? STEPS[sub] : undefined;
  if (!step || isWrong(sub, rest)) refuse(USAGE);
  try {
    await step({ root, rest, context });
  } catch (error) {
    if (error instanceof Error && refusals.some((known) => error instanceof known)) {
      refuse(error.message);
    }
    throw error;
  }
  return DONE;
};
