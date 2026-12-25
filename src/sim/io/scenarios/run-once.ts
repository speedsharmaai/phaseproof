// One run: check, build, start, play, judge, and remove everything that was made.
import { setField } from '../../../kernel';
import { parseRunArgs } from '../../scenarios/run-args';
import { summary } from '../../scenarios/run-summary';
import { refuse } from '../../environment/refusal';
import { onlineSetup, type OnlineIo } from '../environment/online';
import { teardown } from '../environment/teardown';
import { registerCleanup, type Held } from './run-cleanup';
import { playable } from './run-context';
import type { RunEnv } from './run-env';
import { finishRun, versionsOf, type Done } from './run-finish';
import { planRun, type Options, type Plan } from './run-plan';
import { playAll } from './run-scenarios';
import { browserFor, imageIds, startUp } from './run-up';
import { addWorktree } from './run-worktree';

type Out = (line: string) => void;

// The checkout to build the old code from. One made here is the run's to remove.
const checkout = ({ machine, options, base }: Plan, held: Held): string | null => {
  if (options.ref !== 'base') return null;
  if (options.worktree) return options.worktree.tree;
  const worktree = addWorktree(machine.root, base);
  setField(held, 'worktree', worktree);
  return worktree.tree;
};

const playRun = async (plan: Plan, held: Held, out: Out): Promise<Done> => {
  const supplied = imageIds(plan.machine, plan.options.images);
  const tree = checkout(plan, held);
  const before = versionsOf(plan, tree);
  const browser = await browserFor(plan, out);
  const started = await startUp(plan, { supplied, tree }, out);
  const playing = playable(plan, started, browser);
  setField(held, 'faults', playing.faults);
  const scenarios = await playAll(plan, playing, out);
  return finishRun(plan, { before, tree, browser, started, playing, scenarios });
};

export const runOnce = async (env: RunEnv, options: Options, out: Out): Promise<Done> => {
  const plan = planRun(env, options, out);
  const { machine, project } = plan;
  const held: Held = { worktree: null, faults: null };
  const stopGuard = registerCleanup(plan, held);
  try {
    return await playRun(plan, held, out);
  } finally {
    await machine.stopper.checkpoint();
    try {
      teardown(machine, project);
    } finally {
      held.worktree?.remove();
    }
    await machine.stopper.checkpoint();
    stopGuard();
    await machine.stopper.checkpoint();
  }
};

export type Command = {
  readonly args: readonly string[];
  readonly out: Out;
  readonly io?: OnlineIo | undefined;
};

export const simRun = async (env: RunEnv, { args, out, io = {} }: Command): Promise<void> => {
  const { online: isOnline, ...parsed } = parseRunArgs(args);
  const online = isOnline ? await onlineSetup(env.root, out, io) : null;
  const { record } = await runOnce(env, { ...parsed, online }, out);
  if (summary(record, out)) return;
  refuse(
    record.scenarios.some((scenario) => !scenario.ok)
      ? 'a scenario failed'
      : 'this run cannot count as proof',
  );
};
