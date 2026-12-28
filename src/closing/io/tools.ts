// What the command line hands in: these live in folders above, or are not converted yet.
import type { Signature } from '../../sim/io';

export type Tools = {
  readonly hostProblems: (root: string) => readonly string[];
  readonly signProof: (root: string) => Signature;
  readonly out: (text: string) => void;
};

export type Project = { readonly root: string; readonly current: string };
