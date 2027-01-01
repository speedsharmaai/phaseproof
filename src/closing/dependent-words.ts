// What the gate says about the files that depend on a change, and about edits outside Touches.
import { notCompared, type Dependents, type Uncompared } from '../affected';
import { printable } from '../kernel';
import type { DependentRuling } from '../reviews';
import { listed } from './words';

const NAMED_IN_A_WARNING = 50;

export type Asked = {
  readonly dependents: Dependents;
  // Why the changed files were not compared, or null when they were.
  readonly why: Uncompared | null;
  readonly rulings: ReadonlyMap<string, DependentRuling>;
};

export type JudgedDependents = {
  readonly broken: readonly string[];
  readonly warnings: readonly string[];
};

const warning = (says: string, paths: readonly string[]): readonly string[] =>
  paths.length ? [`${says}: ${listed(paths.map(printable), NAMED_IN_A_WARNING)}`] : [];

const brokenNames = ({ dependents, rulings }: Asked): readonly string[] => {
  const { named, found, outside } = dependents;
  return [...named, ...found, ...outside]
    .filter(({ id }) => rulings.get(id) === 'broken')
    .map(({ path }) => printable(path));
};

// An id can leave the list while no code changes, for example through an attribute of git.
const brokenUnasked = ({ dependents, rulings }: Asked): readonly string[] => {
  const { named, found, outside } = dependents;
  const asked = new Set([...named, ...found, ...outside].map(({ id }) => id));
  return [...rulings].flatMap(([id, said]) => (said === 'broken' && !asked.has(id) ? [id] : []));
};

export const judgeDependents = (asked: Asked): JudgedDependents => {
  const { dependents, why, rulings } = asked;
  const unruled = (
    entries: readonly { readonly id: string; readonly path: string }[],
  ): readonly string[] => entries.filter(({ id }) => !rulings.has(id)).map(({ path }) => path);
  return {
    broken: brokenNames(asked),
    warnings: [
      ...(why === null
        ? []
        : [
            `the changed files were not compared for dependents, because ${notCompared(why)}. Only the files under **Used by:** were asked about`,
          ]),
      ...warning('the code review did not rule on these dependent files, so open each one', [
        ...unruled(dependents.named),
        ...unruled(dependents.found),
      ]),
      ...warning(
        'changed outside **Touches:** with no ruling from the code review',
        unruled(dependents.outside),
      ),
      ...warning(
        'the code review says broken for an entry that is not on the list now, so read its line under Dependents',
        brokenUnasked(asked),
      ),
    ],
  };
};

export const brokenDependent = (names: readonly string[]): string =>
  `the code review says ${names.join(', ')} is broken. Fix it, and if **Touches:** does not cover it, the owner adds it to scope.md and approves again; then get a new code review`;
