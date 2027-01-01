// Why the gate refuses, as data. The words for it are the job of hosts/.
type Phase = { readonly phase: string };
type ProjectPath = { readonly path: string };
type None = Readonly<Record<never, never>>;

export type ClosedFacts = {
  readonly 'no-phase': None;
  readonly 'not-approved': Phase;
  readonly 'approval-damaged': Phase;
  readonly blocked: Phase;
  readonly 'scope-changed': Phase & {
    readonly isQuick: boolean;
    readonly lockedTests: readonly string[];
    readonly simFiles: readonly string[];
  };
  readonly 'config-changed': Phase & { readonly what: string };
  readonly 'gate-passed': Phase;
};

export type RefusalFacts = ClosedFacts & {
  readonly 'record-command': None;
  readonly 'reviews-command': None;
  readonly 'online-command': { readonly typed: string };
  readonly 'owner-command': { readonly action: string };
  readonly 'too-long': None;
  readonly unreadable: { readonly tool: unknown };
  readonly 'record-file': ProjectPath;
  readonly 'hook-config': ProjectPath;
  readonly 'locked-test': ProjectPath & Phase;
  readonly 'signed-file': ProjectPath & Phase;
  readonly 'outside-touches': ProjectPath & Phase & { readonly isQuick: boolean };
};

type Of<Facts, Kind extends keyof Facts> = {
  [Each in Kind]: { readonly kind: Each; readonly facts: Facts[Each] };
}[Kind];

export type Refusal<Kind extends keyof RefusalFacts = keyof RefusalFacts> = Of<RefusalFacts, Kind>;

export type Closed = Refusal<keyof ClosedFacts>;

export type Verdict =
  { readonly allow: true } | { readonly allow: false; readonly refusal: Refusal };

export const ALLOW: Verdict = { allow: true };

export const refuse = (refusal: Refusal): Verdict => ({ allow: false, refusal });
