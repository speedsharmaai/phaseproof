// `phaseproof review`: each reviewer in turn, and every failure told at the end.
import { baseOf } from '../../gate/io';
import { readJson } from '../../kernel/io';
import { approvalFile, reviewFile, type Outside } from '../../phase';
import { assertWritable, configChanged, loadProviders, loadRoles, phaseDir } from '../../phase/io';
import { MAX_ROUNDS, messageOf, outsideFile, plural } from '../outside';
import { ask, briefFor, prepare, type ReviewRun, type Reviewer } from './ask';
import { firstReviewer } from './first';
import { takeLock } from './lock';
import { headed, save, type Kept } from './save';

export const reviewersFor = (root: string, role: string): readonly Outside[] => {
  const roles = loadRoles(root);
  const [problem] = roles.problems;
  if (problem) throw new Error(`${problem.key} ${problem.message} (.phaseproof/config.json)`);
  return roles.outside.filter((entry) => entry.role === role);
};

type Told = {
  readonly name: string;
  readonly saved: Kept;
  readonly round: number;
  readonly seconds: string;
  readonly leftOut: number;
  readonly isChanged: boolean;
};

const tell = (out: ReviewRun['out'], told: Told): void => {
  const { name, saved, round, seconds, leftOut, isChanged } = told;
  const { verdict, blockers } = saved.outcome;
  const left = leftOut ? `, ${plural(leftOut, 'file')} left out of the brief` : '';
  out(
    `${name.padEnd(10)} ${verdict.padEnd(5)} ${plural(blockers.length, 'blocker')}, ${seconds}s, round ${round}/${MAX_ROUNDS}${left}`,
  );
  for (const blocker of blockers.slice(0, 3)) out(`           ${blocker.trim()}`);
  if (!saved.isCounted) {
    out(
      `           WARNING: the round count in the git directory could not be written; only the in-tree record counted this round`,
    );
  }
  if (isChanged) {
    out(
      `           WARNING: ${name} changed files in the project while it ran (git status differs). Look at git status before going on`,
    );
  }
};

// Answers what went wrong after the reply came.
const reviewOne = async (review: ReviewRun, reviewer: Reviewer): Promise<string | null> => {
  const prepared = prepare(review, reviewer);
  const { provider, round } = prepared;
  const brief = briefFor(review, reviewer, provider);
  const startedMs = Date.now();
  const { reply, changed } = await ask(review, { reviewer, provider, brief: brief.text });
  const saved = save(review, { reviewer, prepared, file: headed(reviewer, reply) });
  const seconds = ((Date.now() - startedMs) / 1000).toFixed(1);
  const leftOut = brief.left.length;
  const name = reviewer.provider;
  tell(review.out, { name, saved, round, seconds, leftOut, isChanged: changed });
  return saved.failure;
};

export type Wanted = {
  readonly phase: string;
  readonly kind: string;
  readonly only?: string | null;
  readonly outsideOnly?: boolean;
  readonly env?: NodeJS.ProcessEnv;
  readonly out: (line: string) => void;
};

// The approval a code review takes its base from.
const approvalFor = (root: string, { phase, kind }: Wanted): unknown => {
  const approval = readJson(approvalFile(root, phase), null);
  if (kind === 'code') {
    if (!approval) {
      throw new Error(
        `phase ${phase} is not approved yet, so there is no base to take the diff from`,
      );
    }
    if (configChanged(root, phase)) {
      throw new Error(
        'the roles or providers in .phaseproof/config.json changed since the approval. The owner approves again first',
      );
    }
  }
  if (!phaseDir(root, phase)) {
    throw new Error(
      `phase ${phase} has no folder under phases/, and .phaseproof/state.json says it is the current phase. Check the file with the Read tool`,
    );
  }
  return approval;
};

const chosen = (root: string, wanted: Wanted): readonly Reviewer[] => {
  const { kind, only = null, outsideOnly = false } = wanted;
  const listed = reviewersFor(root, kind === 'code' ? 'code-reviewer' : 'doc-reviewer');
  const first = outsideOnly ? null : firstReviewer(root, kind);
  const all: readonly Reviewer[] = first ? [first, ...listed] : listed;
  if (!only) return all;
  const named = all.filter((reviewer) => reviewer.provider === only);
  if (!named.length) throw new Error(`${only} is not an outside ${kind} reviewer in the roles`);
  return named;
};

const failureOf = async (review: ReviewRun, reviewer: Reviewer): Promise<string | null> => {
  try {
    return await reviewOne(review, reviewer);
  } catch (error) {
    return `${reviewer.provider}: ${messageOf(error)}`;
  }
};

// One at a time, in order.
const askEach = (review: ReviewRun, reviewers: readonly Reviewer[]): Promise<readonly string[]> =>
  reviewers.reduce(async (before: Promise<readonly string[]>, reviewer) => {
    const failures = await before;
    const failure = await failureOf(review, reviewer);
    return failure === null ? failures : [...failures, failure];
  }, Promise.resolve([]));

export const runReviews = async (root: string, wanted: Wanted): Promise<void> => {
  const { phase, kind, env = process.env, out } = wanted;
  const base = baseOf(approvalFor(root, wanted));
  const reviewers = chosen(root, wanted);
  if (!reviewers.length) {
    return out(`no outside ${kind} reviewers are set in the roles. Nothing to do`);
  }
  const { providers } = loadProviders(root);
  assertWritable(
    root,
    reviewers.map((reviewer) =>
      reviewer.first
        ? reviewFile(root, phase, kind)
        : outsideFile(root, { phase, kind }, reviewer.provider),
    ),
  );
  const release = takeLock(root);
  const review = { root, phase, kind, base, providers, env, out };
  const failures = await askEach(review, reviewers).finally(release);
  if (failures.length) throw new Error(failures.join('\n'));
};
