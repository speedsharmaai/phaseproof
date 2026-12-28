// Everything a report is made from, as it was read. Choosing what to show reads nothing more.
import type { Manifest, RunRecord, ScenarioEnd } from '../sim';

export type StoredRun = { readonly record: RunRecord; readonly dir: string };

export type ThreeRuns = readonly [StoredRun, StoredRun, StoredRun];

// What `sim compare` says of a scenario, or what was stored when that can no longer be worked out.
export type Judged = {
  readonly name?: unknown;
  readonly status: unknown;
  readonly note?: unknown;
  readonly changed?: readonly unknown[];
  readonly noisy?: readonly unknown[];
  readonly same?: readonly unknown[];
  readonly screens?: unknown;
};

export type CaseRead = {
  readonly result: ScenarioEnd;
  // The scenario as it ran, else as sim/ has it now, else null.
  readonly def: unknown;
  readonly isAsRun: boolean;
  readonly compared: Judged;
  // What each step saw, by label. Null when it is not on disk as the run recorded it.
  readonly details: ReadonlyMap<unknown, unknown>;
};

export type Gathered = {
  readonly phase: string;
  // The record of the last compare.
  readonly record: unknown;
  readonly runs: ThreeRuns;
  readonly cases: readonly CaseRead[];
  readonly manifest: Partial<Manifest>;
  readonly notes: readonly string[];
  readonly scope: string;
  readonly folder: string | null;
  readonly checks: { readonly run: unknown; readonly note: string | null };
  readonly stack: readonly unknown[];
};
