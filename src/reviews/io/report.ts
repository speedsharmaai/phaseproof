import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord, readOrDefault } from '../../kernel';
import { readJson } from '../../kernel/io';
import { approvalFile, blockFile, gateFile, padPhase } from '../../phase';
import { loadState } from '../../phase/io';
import { reportText, type Phase } from '../report';
import { readHistory } from './history';

const isFolder = (path: string): boolean =>
  readOrDefault(() => statSync(path).isDirectory(), false);

type Folder = { readonly number: string; readonly name: string };

const phaseFolder = (root: string, folder: string): Folder | null => {
  const [, number = '', name = ''] = /^phase-(\d{2,3})(?:-(.*))?$/.exec(folder) ?? [];
  if (!number || padPhase(number) !== number) return null;
  return isFolder(join(root, 'phases', folder)) ? { number, name } : null;
};

// The phases that have a folder, by number, with the name the folder gives each.
const folders = (root: string): Map<string, string> => {
  const found = new Map<string, string>();
  const names = readOrDefault(() => readdirSync(join(root, 'phases')).sort(), []);
  for (const folder of names.flatMap((each) => phaseFolder(root, each) ?? [])) {
    if (!found.has(folder.number)) found.set(folder.number, folder.name);
  }
  return found;
};

const statusOf = (root: string, phase: string, current: unknown): string => {
  if (existsSync(blockFile(root, phase))) return 'blocked';
  if (existsSync(approvalFile(root, phase))) return 'building';
  return phase === current ? 'planning' : 'not started';
};

const warningsIn = (gate: unknown): number => {
  const record = isRecord(gate) ? gate : {};
  const { warnings, testWarnings } = record;
  if (Array.isArray(warnings)) return warnings.length;
  return Array.isArray(testWarnings) ? testWarnings.length : 0;
};

const phaseOf = (root: string, [phase, name]: [string, string], current: unknown): Phase => {
  const gate = readJson(gateFile(root, phase), null);
  if (!gate) return { phase, name, status: statusOf(root, phase, current), gateWarnings: null };
  return { phase, name, status: 'gate passed', gateWarnings: warningsIn(gate) };
};

export const report = (root: string): string => {
  const state = loadState(root);
  const current = isRecord(state) ? state['phase'] : null;
  const history = readHistory(root);
  const all = folders(root);
  for (const { phase } of history) if (!all.has(phase)) all.set(phase, '');
  const phases = [...all]
    .sort(([first], [second]) => Number(first) - Number(second))
    .map((each) => phaseOf(root, each, current));
  return reportText(phases, history);
};
