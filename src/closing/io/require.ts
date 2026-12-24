// What both `approve` and `gate` insist on.
import { basename } from 'node:path';
import { readText } from '../../kernel/io';
import { reviewFile, SCOPE_LINES, scopeList, type Roles } from '../../phase';
import { installedHosts, loadRoles, phaseDirs, scopeText } from '../../phase/io';
import { parseVerdict, type FirstReview } from '../../reviews';
import { firstReview, strictFirst } from '../../reviews/io';
import { refuse } from '../refusal';
import type { Tools } from './tools';

export const oneFolder = (root: string, phase: string): string | null => {
  const dirs = phaseDirs(root, phase);
  if (dirs.length > 1) {
    const names = dirs.map((dir) => basename(dir)).join(', ');
    refuse(
      `phase ${phase} has ${dirs.length} folders (${names}). Keep one; a quick fix waits for the current phase or goes into its scope.`,
    );
  }
  return dirs[0] ?? null;
};

export const removalAllowance = (root: string, phase: string): string =>
  scopeList(scopeText(root, phase), SCOPE_LINES.removesTests).join(', ');

export type Review = { readonly phase: string; readonly kind: string };

const reviewRefusal = ({ phase, kind }: Review, why: string): never =>
  refuse(
    `${kind} review for phase ${phase}: ${why} (.phaseproof/reviews/phase-${phase}-${kind}.md)`,
  );

export const passedReview = (root: string, review: Review): string => {
  const text = readText(reviewFile(root, review.phase, review.kind));
  const verdict = parseVerdict(text);
  if (!verdict.pass || text === null) return reviewRefusal(review, verdict.reason);
  return text;
};

type Seen = { readonly text: string; readonly approval?: unknown };

export const firstSeen = (
  root: string,
  review: Review,
  { text, approval = null }: Seen,
): FirstReview | null => {
  if (!strictFirst(root, review.kind)) return null;
  const found = firstReview(root, review, { text, approval });
  if (!found.ok) return reviewRefusal(review, found.why);
  return found;
};

export const hostsInPlace = (
  root: string,
  hostProblems: Tools['hostProblems'],
  approvedWith: unknown = null,
): void => {
  const [problem] = hostProblems(root);
  if (problem !== undefined) refuse(problem);
  const installed = installedHosts(root);
  const signed: readonly unknown[] = Array.isArray(approvedWith) ? approvedWith : [];
  const missing = signed.filter((host) => !installed.some((name) => name === host));
  if (missing.length) {
    refuse(
      `phase was approved with ${missing.join(', ')} installed, but .phaseproof/approvals/hosts.json no longer lists it. The owner runs phaseproof install ${String(missing[0])}, then approves again`,
    );
  }
};

export const rolesInOrder = (root: string): Roles => {
  const roles = loadRoles(root);
  const [problem] = roles.problems;
  if (problem) refuse(`${problem.key} ${problem.message} (.phaseproof/config.json)`);
  return roles;
};
