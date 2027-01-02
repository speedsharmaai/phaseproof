import { refuse } from '../../closing';
import { currentPhase, isActive, loadState } from '../../phase/io';
import { isRecord } from '../../kernel';
import type { OnlineIo } from '../../sim/io';
import type { Outcome } from '../outcome';
import type { Engine } from './engine';

export type Context = {
  readonly engine: Engine;
  // Where a long run reports as it goes.
  readonly say: (text: string) => void;
  // The same on standard error, where standard output holds a result alone.
  readonly progress?: (text: string) => void;
  // Who is at the other end, for what only the owner may do.
  readonly io: OnlineIo;
  // Where the command was started, which may be below the project.
  readonly folder?: string | undefined;
};

export type Command = (
  root: string,
  args: readonly string[],
  context: Context,
) => Outcome | Promise<Outcome>;

export type Tracked = Readonly<Record<string, unknown>> & { readonly phase: string };

// The state of a tracked project, with its phase. Every command but a few starts here.
export const requireActive = (root: string): Tracked => {
  if (!isActive(root)) refuse('this project is not tracked yet. Run: phaseproof init');
  const phase = currentPhase(root);
  if (!phase) {
    refuse(
      '.phaseproof/state.json cannot be read or has no valid phase number. Run: phaseproof doctor',
    );
  }
  const state = loadState(root);
  return { ...(isRecord(state) ? state : {}), phase };
};
