// The test command of a project, and what to warn about in the commands that were named.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, field, isRecord, parseJson } from '../../kernel';
import { stepsIn, type ScriptsAt, type Steps } from '../steps';

export const scriptsIn =
  (root: string): ScriptsAt =>
  (folder) => {
    const read = attempt(() => parseJson(readFileSync(join(root, folder, 'package.json'), 'utf8')));
    const scripts = read.ok && isRecord(read.value) ? field(read.value, 'scripts') : null;
    if (!isRecord(scripts)) return {};
    return Object.fromEntries(
      Object.entries(scripts).flatMap(([name, command]) =>
        typeof command === 'string' ? [[name, command]] : [],
      ),
    );
  };

// Null when none is named and `package.json` has no test script.
export const testCommandOf = (root: string, given: string | null): string | null =>
  given ?? ((scriptsIn(root)('')['test'] ?? '').trim() === '' ? null : 'npm test');

export const warningsFor = (root: string, command: string): Steps =>
  stepsIn(command, scriptsIn(root));
