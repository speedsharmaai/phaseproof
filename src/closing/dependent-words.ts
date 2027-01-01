// What the gate says about the files that depend on a change, and about edits outside Touches.
import type { Dependents } from '../affected';
import { printable } from '../kernel';
import type { DependentRuling } from '../reviews';
import { listed } from './words';

const NAMED_IN_A_WARNING = 50;

export type Why = 'no-git' | 'no-commit' | 'no-base' | 'approval-base' | 'git-failed';

const NOT_COMPARED: Readonly<Record<Why, string>> = {
  'no-git': 'this folder is not a git repository',
  'no-commit': 'there is no commit yet',
  'no-base': 'the commit this phase started on is gone',
  'approval-base': 'the commit this phase started on is not there to compare with',
  'git-failed': 'git could not read this repository',
};

export type Asked = {
  readonly dependents: Dependents;
  // Why the changed files were not compared, or null when they were.
  readonly why: Why | null;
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
            `the changed files were not compared for dependents, because ${NOT_COMPARED[why]}. Only the files under **Used by:** were asked about`,
          ]),
      ...warning('the code review did not rule on these dependent files, so open each one', [
        ...unruled(dependents.named),
        ...unruled(dependents.found),
      ]),
      ...warning(
        'changed outside **Touches:** with no ruling from the code review',
        unruled(dependents.outside),
      ),
    ],
  };
};

export const brokenDependent = (names: readonly string[]): string =>
  `the code review says ${names.join(', ')} is broken. Fix it, and if **Touches:** does not cover it, the owner adds it to scope.md and approves again; then get a new code review`;
