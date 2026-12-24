// What is said about outside reviewers: refusals, the lines of `status` and `report`.
import { ppPath } from '../phase';

export const MAX_ROUNDS = 3;

export const outsideName = (phase: string, kind: string, provider: string): string =>
  `phase-${phase}-${kind}.${provider}.md`;

export const outsideFile = (
  root: string,
  { phase, kind }: { readonly phase: string; readonly kind: string },
  provider: string,
): string => ppPath(root, 'reviews', outsideName(phase, kind, provider));

export const plural = (count: number, unit: string): string =>
  `${count} ${unit}${count === 1 ? '' : 's'}`;

export const duration = (ms: number): string =>
  ms >= 60000
    ? plural(Math.round(ms / 60000), 'minute')
    : plural(Math.max(1, Math.round(ms / 1000)), 'second');

export const refusalFor = (name: string, state: string): string =>
  state === 'not allowed'
    ? `${name} is not allowed. The owner runs: /phaseproof:allow ${name}`
    : `${name}'s settings changed since the owner allowed it. The owner looks at the change and runs: /phaseproof:allow ${name}`;

export const messageOf = (error: unknown): string =>
  String(typeof error === 'object' && error && 'message' in error ? error.message : undefined);

export const programGone = (written: unknown, name: string): string =>
  `${String(written)}, where ${name} was allowed, is gone. The owner runs phaseproof allow ${name} again`;
