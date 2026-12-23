// Where the records of a project are.
import { join } from 'node:path';
import { DIR } from './names';

export const ppPath = (root: string, ...parts: readonly string[]): string =>
  join(root, DIR, ...parts);

export const approvalFile = (root: string, phase: string): string =>
  ppPath(root, 'approvals', `phase-${phase}.json`);

export const gateFile = (root: string, phase: string): string =>
  ppPath(root, 'gates', `phase-${phase}.json`);

export const reviewFile = (root: string, phase: string, kind: string): string =>
  ppPath(root, 'reviews', `phase-${phase}-${kind}.md`);

export const runFile = (root: string, phase: string): string =>
  ppPath(root, 'runs', `phase-${phase}-checks.json`);

export const blockFile = (root: string, phase: string): string =>
  ppPath(root, 'blocks', `phase-${phase}.json`);
