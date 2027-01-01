// The words phaseproof writes into a project and reads out of its planning docs.
import { foldName } from '../kernel';

export const DIR = '.phaseproof';
export const SIM_DIR = 'sim';

export const CONFIG_KEYS = Object.freeze({
  checks: 'checks',
  docPaths: 'docPaths',
  roles: 'roles',
  providers: 'providers',
} as const);

export const SCOPE_LINES = Object.freeze({
  goal: 'Goal',
  doneWhen: 'Done when',
  lockedTests: 'Locked tests',
  removesTests: 'Removes tests',
  gateRuns: 'Gate runs',
  budget: 'Budget',
  proof: 'Proof',
  changesBehaviour: 'Changes behaviour',
  // The files the phase may change: paths, folders, patterns, or `any`.
  touches: 'Touches',
  // The files that depend on what it changes, each with an optional (reason).
  usedBy: 'Used by',
} as const);

export const SCOPE_FILES = ['scope.md', 'tasks.md', 'screens.md'] as const;

export const padPhase = (id: unknown): string => {
  const written = String(id ?? '').trim();
  const number = written.replace(/^phase-/, '');
  if (!/^\d{1,3}$/.test(number)) throw new Error(`not a phase number: ${id}`);
  return number.padStart(2, '0');
};

// Also under the other names a file system gives the folder: any case, a stream, a short name.
export const inStateDir = (relativePath: string): boolean => {
  const [segment = ''] = relativePath.split('/');
  const [stem = ''] = foldName(segment).split(':');
  const name = stem.replace(/(?<![. ])[. ]+$/, '');
  return name === DIR || /^phasep~\d+$/.test(name);
};
