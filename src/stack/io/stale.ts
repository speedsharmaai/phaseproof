import { statSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord } from '../../kernel';
import { LONG_RECORD, readJson } from '../../kernel/io';
import { ppPath } from '../../phase';
import { isInsidePath, type Staleness } from '../stale';

const modifiedMs = (file: string): number | null => {
  try {
    return statSync(file).mtimeMs;
  } catch (error) {
    if (!isRecord(error)) throw error;
    return null;
  }
};

const inputsOf = (saved: unknown): readonly string[] | null => {
  if (!isRecord(saved)) return null;
  const inputs = saved['inputs'];
  return Array.isArray(inputs) && inputs.every(isInsidePath) ? inputs : null;
};

export const staleStack = (root: string): Staleness => {
  const file = ppPath(root, 'stack.json');
  const writtenMs = modifiedMs(file);
  if (writtenMs === null) return { damaged: false, changed: [], deleted: [] };
  const inputs = inputsOf(readJson(file, null, LONG_RECORD));
  if (!inputs) return { damaged: true, changed: [], deleted: [] };
  const times = inputs.map((rel) => ({ rel, timeMs: modifiedMs(join(root, rel)) }));
  return {
    damaged: false,
    changed: times
      .flatMap(({ rel, timeMs }) =>
        timeMs !== null && timeMs > writtenMs ? [{ rel, timeMs }] : [],
      )
      .sort((a, b) => b.timeMs - a.timeMs)
      .map(({ rel }) => rel),
    deleted: times.flatMap(({ rel, timeMs }) => (timeMs === null ? [rel] : [])),
  };
};
