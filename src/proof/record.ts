// The proof record: what the script writes after `phaseproof proof`, and what can be told about it
// from the record alone.
import { isOneOf, isRecord, sha256 } from '../kernel';
import type { RunRecord } from '../sim';

type Runs = readonly { readonly record: RunRecord }[];

export type Sealed = { readonly containers: boolean; readonly browser: boolean | null };

export const approvalId = (approval: unknown): string => sha256(JSON.stringify(approval));

export const sealedFacts = (runs: Runs): Sealed => {
  const browsers = runs.flatMap(({ record }) => (record.browser ? [record.browser] : []));
  return {
    containers: runs.every(
      ({ record }) =>
        !record.online && record.seal.start.sealed === true && record.seal.end.sealed === true,
    ),
    browser: browsers.length ? browsers.every((browser) => browser.sealed === true) : null,
  };
};

export type ProofRecord = {
  readonly phase: unknown;
  readonly result: 'pass' | 'fail';
  readonly sealed: Sealed;
  readonly sim: string;
  readonly approval: string;
  readonly fingerprint: string | null;
  readonly runs: readonly unknown[];
  readonly changed: readonly unknown[];
  readonly problems: readonly unknown[];
};

type Held = Readonly<Record<string, unknown>>;

const hasVerdict = ({ result, sealed }: Held): boolean =>
  isOneOf(['pass', 'fail'], result) &&
  isRecord(sealed) &&
  typeof sealed['containers'] === 'boolean' &&
  isOneOf([true, false, null], sealed['browser']);

const hasTies = ({ sim, approval, fingerprint }: Held): boolean =>
  typeof sim === 'string' &&
  typeof approval === 'string' &&
  (fingerprint === null || typeof fingerprint === 'string');

const hasLists = ({ runs, changed, problems }: Held): boolean =>
  Array.isArray(runs) && Array.isArray(changed) && Array.isArray(problems);

export const isProofRecord = (value: unknown, phase: string): value is ProofRecord =>
  isRecord(value) &&
  value['phase'] === phase &&
  hasVerdict(value) &&
  hasTies(value) &&
  hasLists(value);

export type Compared = {
  readonly phase: string;
  readonly runs: Runs;
  readonly results: readonly { readonly name: string; readonly status: string }[];
  readonly problems: readonly string[];
  readonly listed: readonly string[];
};

const imagesOf = ({ images }: RunRecord): object =>
  Object.fromEntries(
    Object.entries(images).map(([service, image]) => [
      service,
      { id: image.id, how: image.how, ...(image.ref ? { ref: image.ref } : {}) },
    ]),
  );

const runAt = (runs: Runs, at: number): RunRecord => {
  const found = runs.at(at);
  if (!found) throw new TypeError('a proof record needs the runs of a compare');
  return found.record;
};

export type Stamp = { readonly approval: unknown; readonly at: string };

export const proofOf = (compared: Compared, { approval, at }: Stamp): ProofRecord => {
  const { phase, runs, results, problems, listed } = compared;
  const after = runAt(runs, -1);
  const { before, after: end } = after.fingerprint;
  const isCounted = runs.every(({ record }) => record.counts === true);
  const record = {
    phase,
    at,
    result: problems.length || !isCounted ? ('fail' as const) : ('pass' as const),
    problems,
    sealed: sealedFacts(runs),
    fingerprint: before === end ? end : null,
    sim: after.sim.after,
    approval: approvalId(approval),
    images: { before: imagesOf(runAt(runs, 0)), after: imagesOf(after) },
    runs: runs.map(({ record }) => record.run),
    changed: listed.filter((name) =>
      results.some((result) => result.name === name && result.status === 'changed'),
    ),
  };
  return record;
};
