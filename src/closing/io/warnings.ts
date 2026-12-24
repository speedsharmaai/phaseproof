// What the gate warns about and does not block on.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { field, readOrDefault } from '../../kernel';
import { overBudget, type ReviewDrift } from '../../gate';
import { codeFingerprint, measure, testTampering } from '../../gate/io';
import { gitHead } from '../../kernel/io';
import { scopeBudget } from '../../phase/io';
import type { Judged } from '../../reviews';
import { confirmFacts, judgeFacts } from '../../reviews/io';
import { gateWarnings, noBaseForTests, testLines, testsFailed } from '../gate-words';
import { removalAllowance } from './require';

export const approvedBase = (approval: unknown): unknown =>
  field(approval, 'base') ?? field(approval, 'head') ?? null;

type Gated = { readonly root: string; readonly phase: string; readonly approval: unknown };

const testWarnings = ({ root, phase, approval }: Gated): readonly string[] => {
  try {
    const base = approvedBase(approval);
    if (base === null) {
      return [noBaseForTests(gitHead(root) !== null || existsSync(join(root, '.git')))];
    }
    return testLines(testTampering(root, base, removalAllowance(root, phase)), phase);
  } catch (error) {
    return [testsFailed(error)];
  }
};

// Facts are advice: when they cannot be read the gate goes on without them.
export const factsJudged = ({ root, approval }: Gated, review: string): Judged | null =>
  readOrDefault(() => {
    const fingerprint = codeFingerprint(root, approvedBase(approval));
    if (!fingerprint) return null;
    const paths = [...Object.keys(fingerprint.tracked), ...Object.keys(fingerprint.untracked)];
    return judgeFacts(root, paths, review);
  }, null);

export const factsChecked = ({ root, phase }: Gated, judged: Judged | null): number =>
  readOrDefault(() => confirmFacts(root, phase, judged?.holds ?? []), 0);

export type Seen = {
  readonly changed: readonly unknown[];
  readonly drift: ReviewDrift;
  readonly outside: readonly string[];
  readonly judged: Judged | null;
};

export type Warned = { readonly warnings: readonly string[]; readonly tests: readonly string[] };

export const warningsFor = (gated: Gated, seen: Seen): Warned => {
  const { root, phase, approval } = gated;
  const tests = testWarnings(gated);
  const over = overBudget(scopeBudget(root, phase), measure(root, approvedBase(approval)));
  return { warnings: gateWarnings({ phase, ...seen, over, tests }), tests };
};
