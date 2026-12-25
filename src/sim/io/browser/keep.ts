// Removes the evidence of older runs.
import { existsSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { attempt } from '../../../kernel';
import { readJson, writeJson } from '../../../kernel/io';
import { ppPath } from '../../../phase';
import { listedRuns, retain, type Kept } from '../../browser/retention';

const orderFile = (root: string): string => ppPath(root, 'runs', 'sim-evidence.json');

const remove = (path: string): void =>
  rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

export type Cache = Omit<Kept, 'phase' | 'protect'> & {
  readonly phase: unknown;
  readonly cacheDir: string;
  readonly protect?: readonly string[];
};

// A run folder with no record is one that was cut off before it wrote one (a signal): nothing else
// would ever remove it.
const removeCutOff = (root: string, { run, cacheDir, protect = [] }: Cache): void => {
  // No cache yet.
  const read = attempt(() => (lstatSync(cacheDir).isSymbolicLink() ? [] : readdirSync(cacheDir)));
  for (const name of read.ok ? read.value : []) {
    const isKnown = name === run || protect.includes(name);
    if (!isKnown && !existsSync(ppPath(root, 'runs', 'sim', `${name}.json`))) {
      remove(join(cacheDir, name));
    }
  }
};

// Answers the runs whose evidence went.
export const keepNewest = (root: string, cache: Cache): readonly string[] => {
  removeCutOff(root, cache);
  const { run, cacheDir, protect = [] } = cache;
  const runs = listedRuns(readJson(orderFile(root), []));
  const { list, old } = retain(runs, { phase: String(cache.phase), run, protect });
  for (const each of old) remove(join(cacheDir, each, 'evidence'));
  writeJson(orderFile(root), list);
  return old;
};
