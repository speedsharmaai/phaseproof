// What a run made that must not outlive it, registered with the stopper before anything is made.
import { containerIds } from '../environment/inspect';
import { markInterrupted, removeComposeFiles } from '../environment/records';
import { teardown } from '../environment/teardown';
import type { Faults } from './faults';
import type { Plan } from './run-plan';
import type { Worktree } from './run-worktree';

// Filled in as the run makes things, and read when a signal arrives.
export type Held = { worktree: Worktree | null; faults: Faults | null };

// Returns the function that takes the cleanup steps back.
export const registerCleanup = (plan: Plan, held: Readonly<Held>): (() => void) => {
  const { machine, project, runId } = plan;
  const { root, stopper } = machine;
  const undo = [
    stopper.on('keys', () => removeComposeFiles(root)),
    stopper.on('faults', () => held.faults?.undoAll('interrupt')),
    stopper.on('stamp', () => markInterrupted(root, runId)),
    stopper.on('teardown', () => {
      teardown(machine, project);
      return containerIds(machine, project).length;
    }),
    stopper.on('worktree', () => held.worktree?.remove()),
  ];
  return () => {
    for (const takeBack of undo) takeBack();
  };
};
