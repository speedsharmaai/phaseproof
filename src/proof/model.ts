// What the page shows, already chosen and redacted. A field typed unknown is a value from a stored
// record, which the page writes as text.
export type Status = 'passed' | 'failed' | 'noisy' | 'unexpected';

export type Step = {
  readonly label?: unknown;
  readonly says: unknown;
  readonly cleanup: boolean;
  readonly expected: string;
  readonly asked: unknown;
  readonly state: 'ok' | 'failed' | 'not run';
  readonly happened: string;
  readonly saw?: unknown;
};

export type Row = {
  readonly name: unknown;
  readonly status: 'changed' | 'noisy' | 'same' | 'new' | 'gone';
  readonly before: unknown;
  readonly after: unknown;
};

// The three pictures are places in the list of evidence files.
export type Shot<Picture> = {
  readonly name: unknown;
  readonly status: unknown;
  readonly before: Picture | null;
  readonly after: Picture | null;
  readonly diff: Picture | null;
};

export type Video<Picture> = {
  readonly name: unknown;
  readonly asset: Picture | null;
  readonly note?: unknown;
};

export type Case<Picture = number> = {
  readonly name?: unknown;
  readonly title: unknown;
  readonly why: unknown;
  readonly manual: readonly unknown[];
  readonly status: Status;
  readonly reason: unknown;
  readonly beforeFailure: unknown;
  readonly ms: number;
  readonly steps: readonly Step[];
  readonly compare: { readonly status?: unknown; readonly rows: readonly Row[] };
  readonly shots: readonly Shot<Picture>[];
  readonly videos: readonly Video<Picture>[];
  readonly traces: readonly string[];
  readonly notes: readonly unknown[];
};

export type Failure = {
  readonly title: unknown;
  readonly broken: string;
  readonly expected: unknown;
  readonly happened: unknown;
};

export type CheckRow = {
  readonly cmd: unknown;
  readonly ok: boolean;
  readonly ms: unknown;
  readonly tail: unknown;
};

export type ImageRow = {
  readonly service: unknown;
  readonly image: unknown;
  readonly id: unknown;
  readonly how: unknown;
  readonly before: { readonly id: unknown; readonly how: unknown; readonly ref: unknown } | null;
};

export type Environment = {
  readonly stack: readonly {
    readonly kind: string;
    readonly name: unknown;
    readonly folder: unknown;
  }[];
  readonly images: readonly ImageRow[];
  readonly browser: {
    readonly image?: unknown;
    readonly id?: unknown;
    readonly how: string;
  } | null;
  readonly mocks: readonly { readonly api: unknown; readonly service: unknown }[];
};

export type Model = {
  readonly phase: string;
  readonly name: unknown;
  readonly goal: unknown;
  readonly verdict: 'PASSED' | 'FAILED' | 'INCOMPLETE';
  readonly sealed: boolean;
  readonly unsealed: readonly string[];
  readonly commit: unknown;
  readonly date: unknown;
  readonly problems: readonly unknown[];
  readonly notRun?: readonly unknown[];
  readonly notes: readonly unknown[];
  readonly cases: readonly Case[];
  readonly failures: readonly Failure[];
  readonly checks: {
    readonly ranAt?: unknown;
    readonly note: unknown;
    readonly results: readonly CheckRow[];
  };
  readonly environment: Environment;
};
