// The three runs of the last compare, from their records.
import { join } from 'node:path';
import { field, isRecord } from '../../kernel';
import { LONG_RECORD, readJson } from '../../kernel/io';
import type { RunRecord } from '../../sim';
import { cacheDir, runsDir } from '../../sim/io';
import type { StoredRun, ThreeRuns } from '../gathered';
import { ReportRefusal } from '../refusal';

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

// What a report cannot do without. The rest is taken as the run wrote it.
const isRunRecord = (value: unknown): value is RunRecord =>
  isRecord(value) &&
  Boolean(value['seal']) &&
  Array.isArray(value['scenarios']) &&
  value['scenarios'].every(isScenario) &&
  Boolean(value['fingerprint']) &&
  Boolean(value['sim']);

// Both become file names, so neither may name another folder.
const isFileName = (value: unknown): boolean => !/[\\/\0]|^\.\.?$/.test(String(value));

const isScenario = (value: unknown): boolean => {
  const steps = field(value, 'steps');
  return (
    isFileName(field(value, 'name')) &&
    Array.isArray(steps) &&
    steps.every((step) => isFileName(field(step, 'label')))
  );
};

const isRunId = (value: unknown): value is string =>
  typeof value === 'string' && RUN_ID.test(value);

const runOf = (root: string, id: string): StoredRun => {
  const record = readJson(join(runsDir(root), `${id}.json`), null, LONG_RECORD);
  if (!isRunRecord(record)) {
    throw new ReportRefusal(`the record of run ${id} is missing or damaged. Run phaseproof proof`);
  }
  return { record, dir: join(cacheDir(root), id) };
};

export const loadRuns = (root: string, compared: unknown): ThreeRuns => {
  const ids = field(compared, 'runs');
  if (!Array.isArray(ids) || ids.length !== 3 || !ids.every(isRunId)) {
    throw new ReportRefusal('the record of the last run is damaged. Run phaseproof proof');
  }
  const [before = '', again = '', after = ''] = ids;
  return [runOf(root, before), runOf(root, again), runOf(root, after)];
};
