// Asks one reviewer, after making sure that it may be asked.
import { allowState, gitAsked, gitCount, readAllowed, readLedger } from '../../phase/io';
import { codeFingerprint, fingerprintOf } from '../../gate/io';
import {
  lastAsked,
  roundsUsed,
  settingsHash,
  type Provider,
  type Ledger,
  type Providers,
} from '../../phase';
import type { Fingerprint } from '../../gate';
import { checkSize, type Brief } from '../brief';
import { MAX_ROUNDS, outsideName, programGone, refusalFor } from '../outside';
import { recordedPath } from '../recorded';
import { buildBrief } from './brief';
import { askCommand, type Reply } from './command';
import { askHttp } from './http';

export type Reviewer = {
  readonly provider: string;
  readonly model: string;
  readonly required: boolean;
  // The reviewer named to be asked before any session.
  readonly first?: boolean;
};

export type ReviewRun = {
  readonly root: string;
  readonly phase: string;
  readonly kind: string;
  readonly base: unknown;
  // Read once, before anyone is asked: a reviewer's own program can write the config.
  readonly providers: Providers['providers'];
  readonly env: NodeJS.ProcessEnv;
  readonly out: (line: string) => void;
};

export type Key = { readonly phase: string; readonly kind: string; readonly provider: string };

export type Prepared = {
  readonly provider: Provider;
  readonly key: Key;
  readonly round: number;
  readonly fingerprint: string;
  readonly settings: string;
  // The code as it was when the first reviewer was asked.
  readonly seen: Fingerprint | null;
};

const allowedProvider = ({ root, providers }: ReviewRun, name: string): Provider => {
  const provider = providers[name];
  const state = provider ? allowState(root, provider, name) : 'not allowed';
  if (state !== 'allowed' || !provider) throw new Error(refusalFor(name, state));
  return provider;
};

type Entries = Extract<Ledger, { readonly ok: true }>['entries'];

type Named = { readonly key: Key; readonly name: string };

const roundOf = (review: ReviewRun, entries: Entries, { key, name }: Named): number => {
  const used = Math.max(roundsUsed(entries, key), gitCount(review.root, key));
  if (used < MAX_ROUNDS) return used + 1;
  throw new Error(
    `${name} has reviewed phase ${review.phase} ${review.kind} ${MAX_ROUNDS} times, the most there is. The owner runs: /phaseproof:allow ${name}`,
  );
};

// The same question about the same input would get the same answer, and costs a round.
const assertChanged = (review: ReviewRun, entries: Entries, asked: RoundInput): void => {
  const { root, phase, kind } = review;
  const { key, reviewer, fingerprint, settings } = asked;
  const last = lastAsked(entries, key, settings);
  const isSame = last && last['fingerprint'] === fingerprint;
  if (!isSame && !gitAsked(root, key, { fingerprint, settings })) return;
  const name = reviewer.provider;
  const round = last ? ` (round ${last['round']}, ${last['verdict']})` : '';
  const file = reviewer.first ? `phase-${phase}-${kind}.md` : outsideName(phase, kind, name);
  throw new Error(
    `nothing changed since its last review${round}. Change the ${kind} first, or the owner runs /phaseproof:allow ${name} to ask again about the same ${kind}; the saved review is .phaseproof/reviews/${file}`,
  );
};

type RoundInput = {
  readonly key: Key;
  readonly reviewer: Reviewer;
  readonly fingerprint: string;
  readonly settings: string;
};

const fingerprinted = ({ root, phase, kind, base }: ReviewRun): string => {
  const fingerprint = fingerprintOf(root, phase, { kind, base });
  if (fingerprint) return fingerprint;
  throw new Error(
    `the ${kind} could not be fingerprinted (is this a git repository with a commit?)`,
  );
};

// Everything that can refuse the question, before anything is sent.
export const prepare = (review: ReviewRun, reviewer: Reviewer): Prepared => {
  const { root, phase, kind, base } = review;
  const name = reviewer.provider;
  const provider = allowedProvider(review, name);
  const ledger = readLedger(root);
  if (!ledger.ok) throw new Error(ledger.why);
  const key = { phase, kind, provider: reviewer.first ? `first:${name}` : name };
  const round = roundOf(review, ledger.entries, { key, name });
  const fingerprint = fingerprinted(review);
  const settings = settingsHash(provider);
  assertChanged(review, ledger.entries, { key, reviewer, fingerprint, settings });
  const seen = reviewer.first && kind === 'code' ? codeFingerprint(root, base) : null;
  return { provider, key, round, fingerprint, settings, seen };
};

export const briefFor = (review: ReviewRun, reviewer: Reviewer, provider: Provider): Brief => {
  const { root, phase, kind, base } = review;
  const brief = buildBrief(root, { kind, phase, provider, base });
  checkSize(brief, provider.maxChars, reviewer.provider);
  return brief;
};

const programPath = (root: string, name: string): string => {
  const recorded = recordedPath(readAllowed(root).providers[name]);
  if (recorded.kind === 'path') return recorded.path;
  throw new Error(programGone(recorded.written, name));
};

type Call = { readonly reviewer: Reviewer; readonly provider: Provider; readonly brief: string };

export const ask = async (
  review: ReviewRun,
  { reviewer, provider, brief }: Call,
): Promise<Reply> => {
  const { root, env } = review;
  const question = { model: reviewer.model, brief, env };
  if (provider.kind === 'http') {
    return { reply: await askHttp(provider, question), changed: false };
  }
  const name = reviewer.provider;
  return askCommand(root, { name, provider, path: programPath(root, name) }, question);
};
