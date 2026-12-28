import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { foldersAbove } from '../../kernel';
import { readSettings } from '../../kernel/io';
import { approvalFile, ppPath } from '../files';
import { parseApproval, parseConfig, phaseOfState, type Approval, type Config } from '../parsers';

export const loadConfig = (root: string): Config =>
  parseConfig(readSettings(ppPath(root, 'config.json'), {}));

// As written, because commands copy it and add to it.
export const loadState = (root: string): unknown => readSettings(ppPath(root, 'state.json'), null);

export const currentPhase = (root: string): string | null => phaseOfState(loadState(root));

export const loadApproval = (root: string, phase: string): Approval | null =>
  parseApproval(readSettings(approvalFile(root, phase), null));

export const isActive = (root: string | null | undefined): boolean =>
  root ? existsSync(ppPath(root, 'state.json')) : false;

// The nearest folder at or above `start` that phaseproof is on in, else `start` itself.
export const findRoot = <T extends string | null | undefined>(start: T): T | string => {
  if (!start) return start;
  const full = resolve(start);
  return [...foldersAbove(full), full].findLast(isActive) ?? start;
};
