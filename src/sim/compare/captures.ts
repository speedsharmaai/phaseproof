// What one run saw, as the comparison reads it.
import type { RunRecord, Seen } from '../scenarios/run-record';

export type Run = { readonly record: RunRecord; readonly dir: string };

// What a run kept under each capture name: capture, then field.
export type Captures = Readonly<Record<string, unknown>>;

export type Screenshot = Seen & {
  readonly scenario?: unknown;
  readonly step?: unknown;
  readonly name?: unknown;
  readonly verdict?: unknown;
  readonly diff?: unknown;
};
