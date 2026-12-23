import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { readJson } from '../../kernel/io';
import { approvalFile, ppPath } from '../files';
import { parseApproval, parseConfig, phaseOfState, type Approval, type Config } from '../parsers';

export const loadConfig = (root: string): Config =>
  parseConfig(readJson(ppPath(root, 'config.json'), {}));

// As written, because commands copy it and add to it.
export const loadState = (root: string): unknown => readJson(ppPath(root, 'state.json'), null);

export const currentPhase = (root: string): string | null => phaseOfState(loadState(root));

export const loadApproval = (root: string, phase: string): Approval | null =>
  parseApproval(readJson(approvalFile(root, phase), null));

export const isActive = (root: string | null | undefined): boolean =>
  root ? existsSync(ppPath(root, 'state.json')) : false;

const activeAbove = (folder: string): string | null => {
  if (isActive(folder)) return folder;
  return dirname(folder) === folder ? null : activeAbove(dirname(folder));
};

// The nearest folder at or above `start` that phaseproof is on in, else `start` itself.
export const findRoot = <T extends string | null | undefined>(start: T): T | string =>
  start ? (activeAbove(resolve(start)) ?? start) : start;
