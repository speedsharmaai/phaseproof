// What a step of the simulation works with: the project, docker, and the way to be stopped.
import type { Docker } from './docker';
import type { Stopper } from './stopper';

export type Machine = {
  readonly root: string;
  readonly docker: Docker;
  readonly stopper: Stopper;
};
