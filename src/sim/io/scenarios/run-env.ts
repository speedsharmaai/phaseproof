// What a run is handed, and where it keeps what it saw.
import { ppPath } from '../../../phase';
import type { Manifest } from '../../environment/manifest-types';
import type { Docker } from '../environment/docker';
import type { Stopper } from '../environment/stopper';

export type Out = (line: string) => void;

export type SecretSources = {
  readonly manifest: Manifest;
  readonly scenarios: readonly unknown[];
};

export type RunEnv = {
  readonly root: string;
  readonly stopper: Stopper;
  // The docker client, on the program the owner signed when one is named.
  readonly docker: (pinned: string | null) => Docker;
  // Every value that must not appear in what a run keeps.
  readonly secretsOf: (root: string, sources: SecretSources) => readonly string[];
};

export const runsDir = (root: string): string => ppPath(root, 'runs', 'sim');
export const cacheDir = (root: string): string => ppPath(root, 'cache', 'sim');
