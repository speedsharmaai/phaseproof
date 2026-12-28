// config.json: whether it can be read, and what it says about the roles.
import { readFileSync } from 'node:fs';
import { attempt, field, isTooDeep, parseJson } from '../../kernel';
import { readJson } from '../../kernel/io';
import { describeRole, differsFromDefaults, ppPath, weakReviewerNote } from '../../phase';
import { loadRoles } from '../../phase/io';
import { fail, ok, warn, type Finding, type Tracked } from '../finding';

// A file that is not there is fine.
const parses = (file: string): boolean => {
  const read = attempt(() => parseJson(readFileSync(file, 'utf8')));
  return read.ok ? !isTooDeep(read.value) : field(read.error, 'code') === 'ENOENT';
};

const isStrings = (value: unknown): boolean =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

export const configCheck = ({ root }: Tracked): Finding[] => {
  const file = ppPath(root, 'config.json');
  const broken = parses(file)
    ? []
    : [
        fail(
          '.phaseproof/config.json cannot be read as JSON (a trailing comma, nested too deep, or not a file), so its checks and doc paths are ignored',
        ),
      ];
  const raw = readJson(file, {}) ?? {};
  const oddList = (key: string, rest: string): Finding[] => {
    const value = field(raw, key);
    if (value === undefined || isStrings(value)) return [];
    return [warn(`"${key}" in .phaseproof/config.json is not a list of ${rest}`)];
  };
  return [
    ...broken,
    ...oddList('checks', 'commands, so it is ignored'),
    ...oddList('docPaths', 'paths, so the defaults are used'),
  ];
};

export const rolesCheck = ({ root }: Tracked): Finding[] => {
  const roles = loadRoles(root);
  const problems = roles.problems.map((problem) =>
    warn(
      `${problem.key} ${problem.message} in .phaseproof/config.json; approve refuses it until it is fixed`,
    ),
  );
  const weak = roles.present ? weakReviewerNote(roles.table) : null;
  const found = [...problems, ...(weak ? [warn(weak)] : [])];
  if (!roles.present || roles.problems.length) return found;
  const changed = differsFromDefaults(roles.table);
  const named = changed.length
    ? `: ${changed.map(describeRole).join(', ')}`
    : ', all at their defaults';
  return [
    ...found,
    ok(
      `roles in config.json${named}. If an agent fails with "model not available" on your plan, run phaseproof roles preset lean`,
    ),
  ];
};
