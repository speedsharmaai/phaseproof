// What the outside reviews on record mean for the gate.
import { readText } from '../../kernel/io';
import { reviewsOf, type Ledger, type Outside, type Provider } from '../../phase';
import { allowState, loadProviders, readLedger } from '../../phase/io';
import { askedProblem, nameOf, savedFinding } from '../judge';
import type { Finding, StoredReviewer } from '../judge';
import { MAX_ROUNDS, outsideFile } from '../outside';

export type Judging = {
  readonly phase: string;
  readonly kind: string;
  readonly fingerprint: string | null;
};

type Records = {
  readonly root: string;
  readonly ledger: Ledger;
  readonly providers: Readonly<Record<string, Provider>>;
};

const findingOn = (records: Records, judging: Judging, reviewer: StoredReviewer): Finding => {
  const { root, ledger, providers } = records;
  if (!ledger.ok) return { why: ledger.why, warning: null };
  const { phase, kind, fingerprint } = judging;
  const last = reviewsOf(ledger.entries, { phase, kind, provider: reviewer.provider }).at(-1);
  // Only a text names a provider, and only a text was ever written as one.
  const name = typeof reviewer.provider === 'string' ? reviewer.provider : null;
  const provider = name === null ? undefined : providers[name];
  const isAllowed = (): boolean =>
    provider !== undefined && name !== null && allowState(root, provider, name) === 'allowed';
  const problem = askedProblem({ reviewer, kind, last, provider, isAllowed });
  if (problem !== null || !last || name === null) return { why: problem, warning: null };
  const text = readText(outsideFile(root, judging, name));
  return savedFinding({ reviewer, kind, last, text, fingerprint });
};

export type Judgement = { readonly failures: string[]; readonly warnings: string[] };

// Only a required reviewer can fail the gate; an advisory one that says no is warned about.
export const judgeOutside = (
  root: string,
  judging: Judging,
  reviewers: readonly StoredReviewer[],
): Judgement => {
  const ledger = readLedger(root);
  const { providers } = loadProviders(root);
  const found = reviewers.map((reviewer) => ({
    reviewer,
    ...findingOn({ root, ledger, providers }, judging, reviewer),
  }));
  return {
    failures: found.flatMap(({ reviewer, why }) =>
      reviewer.required && why ? [`${nameOf(reviewer)}: ${why}`] : [],
    ),
    warnings: found.flatMap(({ warning }) => warning ?? []),
  };
};

export const thirdRoundFailure = (
  root: string,
  phase: string,
  reviewers: readonly Outside[],
): string | null => {
  const ledger = readLedger(root);
  if (!ledger.ok) return null;
  const stuck = reviewers
    .filter((reviewer) => reviewer.required)
    .find(({ provider }) => {
      const last = reviewsOf(ledger.entries, { phase, kind: 'code', provider }).at(-1);
      return last && Number(last['round']) >= MAX_ROUNDS && last['verdict'] !== 'PASS';
    });
  return stuck ? `outside reviewer ${stuck.provider} did not pass in its third round` : null;
};
