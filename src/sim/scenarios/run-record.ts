// The record of one run, and why it cannot count as proof.
import type { BrowserSpec } from '../browser/spec';

export type Versions = { readonly code: string | null; readonly sim: string };

// What a step left: its number, label, hash and, when it failed, why.
export type StepEnd = Readonly<Record<string, unknown>> & { readonly ok: boolean };

export type ScenarioEnd = {
  readonly name: string;
  readonly ok: boolean;
  readonly steps: readonly StepEnd[];
  readonly file: string;
  readonly def: string;
};

export type Image = {
  readonly how: string;
  readonly ref?: string;
  readonly id?: unknown;
};

export type BrowserNote =
  | { readonly mode: 'host'; readonly sealed: false; readonly note: string }
  | {
      readonly mode: 'container';
      readonly sealed: true;
      readonly playwright: string;
      readonly image: string;
      readonly imageId: string;
    };

export type EvidenceKind = { readonly kind: string; readonly large?: unknown };

export type Seal = {
  readonly start: { readonly sealed: boolean; readonly probe: unknown };
  readonly end: { readonly sealed: boolean; readonly reasons: readonly string[] };
};

export type RunRecord = {
  readonly at: string;
  readonly phase: unknown;
  readonly run: string;
  readonly ref: string;
  readonly role: string;
  readonly online?: { readonly addresses: Readonly<Record<string, string>> };
  readonly commit: string | null;
  readonly base: unknown;
  readonly project: string;
  readonly note: string | undefined;
  readonly fingerprint: { readonly before: string | null; readonly after: string | null };
  readonly seal: Seal;
  readonly sim: { readonly before: string; readonly after: string; readonly signed: boolean };
  readonly images: Readonly<Record<string, Image>>;
  readonly used: Readonly<Record<string, { readonly image: unknown; readonly id: unknown }>>;
  readonly scenarios: readonly ScenarioEnd[];
  readonly browser?: BrowserNote;
  readonly evidence?: readonly EvidenceKind[];
  readonly counts: boolean;
  readonly why: readonly string[];
};

export type Doubts = {
  readonly before: Versions;
  readonly after: Versions;
  readonly browserMode: BrowserSpec['mode'] | null;
  readonly isOnline: boolean;
  readonly isSealed: boolean;
  readonly isSimChanged: boolean;
  readonly isUnsigned: boolean;
  readonly isApproved: boolean;
};

export const whyNotProof = (doubts: Doubts): readonly string[] => {
  const { before, after, isOnline } = doubts;
  const found: readonly (readonly [boolean, string])[] = [
    [
      before.code === null || after.code === null,
      'git could not list the code, so this run is not tied to it',
    ],
    [before.code !== after.code, 'code changed during the run'],
    [
      doubts.browserMode === 'host',
      'browser not sealed: a browser step ran on the host, which can reach anything this ' +
        'machine can',
    ],
    [isOnline, 'this run had the network on: it is not sealed, so it is never proof'],
    [!isOnline && !doubts.isSealed, 'the simulation was not sealed when the run ended'],
    [doubts.isSimChanged, 'sim/ changed during the run'],
    [doubts.isUnsigned, 'this phase requires proof and sim/ is not signed yet'],
    [!doubts.isApproved, 'this phase is not approved yet'],
  ];
  return found.filter(([applies]) => applies).map(([, why]) => why);
};
