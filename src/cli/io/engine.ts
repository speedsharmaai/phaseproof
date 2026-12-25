// What a run of the simulation is handed: one stopper for the process, and docker clients that
// share it.
import { createDocker, createStopper, type Docker, type Machine, type Stopper } from '../../sim/io';
import { collectSecrets, type RunEnv } from '../../sim/io';

export type Engine = {
  readonly stopper: () => Stopper;
  // On the program the owner signed, when one is named.
  readonly docker: (root: string, pinned: string | null) => Docker;
};

// `exit` ends the process, after the cleanup a signal asks for.
export const createEngine = (exit: (code: number) => void): Engine => {
  const stopper = createStopper(exit);
  return {
    stopper: () => stopper,
    docker: (root, pinned) => createDocker({ root, stopper, pinned }),
  };
};

export const machineOf = (engine: Engine, root: string): Machine => ({
  root,
  docker: engine.docker(root, null),
  stopper: engine.stopper(),
});

export const runEnvOf = (engine: Engine, root: string): RunEnv => ({
  root,
  stopper: engine.stopper(),
  docker: (pinned) => engine.docker(root, pinned),
  secretsOf: (at, sources) => collectSecrets(at, sources).secrets,
});
