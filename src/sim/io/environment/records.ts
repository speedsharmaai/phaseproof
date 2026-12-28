// The files a simulation leaves under .phaseproof/.
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord, readOrDefault } from '../../../kernel';
import { readJson, writeJson } from '../../../kernel/io';
import { ppPath } from '../../../phase';
import { currentPhase } from '../../../phase/io';
import { at } from '../../environment/seal-fields';
import { serviceOf } from '../../environment/seal';
import { containerIds, inspect } from './inspect';
import type { Machine } from './machine';

export const recordFile = (root: string): string =>
  ppPath(root, 'runs', `phase-${currentPhase(root)}-sim.json`);

// The compose model Docker filled in from the environment: with --online it holds the owner's
// real keys.
export const composeFile = (root: string): string =>
  ppPath(root, 'cache', `phase-${currentPhase(root)}-sim.compose.json`);

export const faultFile = (root: string): string => ppPath(root, 'runs', 'sim-faults.json');

// Of every phase: the phase can change while a run is on, and the file can hold real keys.
export const removeComposeFiles = (root: string): void => {
  const folder = ppPath(root, 'cache');
  const names = readOrDefault(() => readdirSync(folder), []);
  for (const name of names.filter((one) => /^phase-.*-sim\.compose\.json$/.test(one))) {
    rmSync(join(folder, name), { force: true });
  }
};

export const activeFaults = (root: string): readonly unknown[] => {
  const list = readJson(faultFile(root), []);
  return Array.isArray(list) ? list : [];
};

const savedRecord = (root: string, fallback: unknown): unknown =>
  readJson(recordFile(root), fallback);

// Only the record this run wrote: an interrupt before it is written must not mark the run before.
export const markInterrupted = (root: string, run: string): void => {
  const saved = savedRecord(root, null);
  if (!isRecord(saved) || !run || saved['run'] !== run) return;
  writeJson(recordFile(root), { ...saved, interrupted: new Date().toISOString() });
};

// What the run left behind, saved before it tears the simulation down, so sim status can say the
// system ended whole.
export const noteAfter = (machine: Machine, project: string): unknown => {
  const { root } = machine;
  const services = inspect(machine, containerIds(machine, project)).map((container) => ({
    service: serviceOf(container),
    state: at(container, 'State', 'Status'),
    health: at(container, 'State', 'Health', 'Status') ?? null,
  }));
  const after = { at: new Date().toISOString(), services, faults: activeFaults(root).length };
  const saved = savedRecord(root, {});
  writeJson(recordFile(root), { ...(isRecord(saved) ? saved : {}), after });
  return after;
};
