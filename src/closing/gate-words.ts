// What `gate` refuses with and warns about.
import type { ReviewDrift, Tampering } from '../gate';
import type { Fact, Judged } from '../reviews';
import { listed } from './words';

export const damagedApproval = (phase: string): string =>
  `.phaseproof/approvals/phase-${phase}.json cannot be read. The owner puts it back as it was, or approves again and has only later changes compared`;

export const staleScope = (
  phase: string,
  { locked, sim }: { readonly locked: readonly string[]; readonly sim: readonly string[] },
): string => {
  if (locked.length) {
    return `locked test ${listed(locked)} changed since phase ${phase} was approved. The owner restores it, or approves again`;
  }
  return sim.length
    ? `${listed(sim)} under sim/ changed since phase ${phase} was approved with proof required. The owner looks at the change and approves again`
    : `phase ${phase} scope changed since approval (scope.md, tasks.md, screens.md or the list of locked tests). Review it and approve again`;
};

const facts = (found: readonly Fact[]): string =>
  listed(found.map((fact) => `${fact.source}:${fact.line}`));

export const brokenFact = (broken: readonly string[], judged: Judged | null): string => {
  const named = judged?.broken.length
    ? facts(judged.broken)
    : broken.map((id) => `[${id}]`).join(', ');
  return `the code review says bound fact ${named} is broken. Fix the code, or, if the scope meant to change that rule, update the fact; then get a new code review`;
};

const MAX_WARNINGS = 50;

const capped = (all: readonly string[]): readonly string[] =>
  all.length > MAX_WARNINGS
    ? [...all.slice(0, MAX_WARNINGS), `and ${all.length - MAX_WARNINGS} more`]
    : all;

const uncompared = (why: string): string => `tests were not compared: ${why}`;

export const testLines = (tests: Tampering | null, phase: string): readonly string[] => {
  if (!tests) return [];
  if ('unverifiable' in tests) {
    const commit = tests.unverifiable.slice(0, 12);
    return [
      uncompared(
        `the approval's base commit ${commit} is gone (rebase or gc). /phaseproof:approve ${phase} --new-base records a new one`,
      ),
    ];
  }
  if ('unchecked' in tests) return [uncompared(tests.unchecked)];
  return capped([
    ...tests.removed.map(
      (file) =>
        `possible deleted test: ${file} (restore it, stage a move with git add -A, or have the owner list it under **Removes tests:**)`,
    ),
    ...tests.skipped.map(({ file, line }) => `possible skip or focus added in ${file}: ${line}`),
    ...(tests.incomplete ? ['the skip check could not read every test diff'] : []),
  ]);
};

export const noBaseForTests = (isInGit: boolean): string =>
  uncompared(
    isInGit
      ? 'this phase was approved before the repository had any history'
      : 'this project is not a git repository',
  );

export const testsFailed = (error: unknown): string =>
  uncompared(String(error instanceof Error ? error.message : undefined));

export type Found = {
  readonly phase: string;
  readonly changed: readonly unknown[];
  readonly drift: ReviewDrift;
  readonly outside: readonly string[];
  readonly over: string | null;
  readonly judged: Judged | null;
  readonly dependents?: readonly string[];
  readonly tests: readonly string[];
};

const SHOWN_FRESH = 10;

const freshLines = (fresh: readonly string[]): readonly string[] => {
  const more = fresh.length - SHOWN_FRESH;
  const shown = fresh
    .slice(0, SHOWN_FRESH)
    .map((file) => `untracked file that appeared after the code review: ${file}`);
  return more > 0
    ? [...shown, `and ${more} more untracked files that appeared after the code review`]
    : shown;
};

const factLines = (judged: Judged | null): readonly string[] => [
  ...(judged?.outdated.length
    ? [
        `the code review says bound fact ${facts(judged.outdated)} is outdated. Update it in its file`,
      ]
    : []),
  ...(judged?.unruled.length
    ? [
        `the code review did not rule on bound fact ${facts(judged.unruled)}, which covers the changed code, so it is not marked checked`,
      ]
    : []),
];

export const gateWarnings = (found: Found): readonly string[] => {
  const { phase, changed, drift, outside, over, judged, dependents = [], tests } = found;
  return [
    ...(changed.length
      ? [
          `scenarios changed as listed under **Changes behaviour:** (${listed(changed)}). Read the proof report before trusting this gate: .phaseproof/proof/phase-${phase}/index.html`,
        ]
      : []),
    ...(drift.warning ? [drift.warning] : []),
    ...outside,
    ...freshLines(drift.fresh),
    ...(over
      ? [
          `this phase changed ${over}. Split the rest into the next phase, or the owner raises the budget and approves again`,
        ]
      : []),
    ...factLines(judged),
    ...dependents,
    ...tests,
  ];
};
