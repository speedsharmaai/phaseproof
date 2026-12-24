// What every step of `sim up` is handed, and how a step gives up.
import type { Door } from '../../environment/compose';
import type { Fields } from '../../environment/seal-fields';
import type { Manifest } from '../../environment/manifest-types';
import { refuse } from '../../environment/refusal';
import { containerIds } from './inspect';
import type { Machine } from './machine';
import { teardown } from './teardown';
import type { Journal } from './up-record';

export type UpOptions = {
  readonly run?: string;
  // The network stays on, so the seal is not required. The owner alone asks for this.
  readonly online?: boolean;
  // May change the rendered compose model (image names, build contexts) before anything is made.
  readonly rewrite?: (model: Fields) => Fields;
};

export type Up = {
  readonly machine: Machine;
  readonly out: (line: string) => void;
  readonly options: UpOptions;
  readonly manifest: Manifest;
  readonly project: string;
  readonly door: Door;
  readonly seconds: number;
  readonly abort: AbortController;
  readonly journal: Journal;
};

// Removes everything, notes why, and refuses.
export const fail = (up: Up, message: string): never => {
  const { machine, project, journal } = up;
  up.abort.abort();
  const removed = teardown(machine, project);
  const left = containerIds(machine, project).length;
  const { reasons } = journal.record();
  journal.save({ reasons: reasons.length ? reasons : [message] });
  const after = left
    ? `${left} containers could not be removed. Run phaseproof sim down.`
    : `Everything was removed (${removed.containers} containers, ${removed.networks} ` +
      `networks, ${removed.volumes} volumes).`;
  return refuse(`${message}\n${after}`);
};
