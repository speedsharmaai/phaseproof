// The roles of a phase, and which model each runs on unless the config says otherwise.
export const ROLES = [
  'researcher',
  'explorer',
  'builder',
  'doc-reviewer',
  'design-reviewer',
  'code-reviewer',
  'ship-verifier',
] as const;

export type RoleName = (typeof ROLES)[number];

export const MODELS: readonly string[] = ['haiku', 'sonnet', 'opus', 'fable'];
export const EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];
export const REVIEWERS: readonly string[] = ['doc-reviewer', 'design-reviewer', 'code-reviewer'];

export const ENTRY_KEYS = Object.freeze({
  role: ['model', 'effort'],
  first: ['provider', 'model'],
  outside: ['provider', 'model', 'required'],
} as const);

export type Choice = { readonly model: string; readonly effort: string };

const role = (model: string, effort: string): Choice => ({ model, effort });

export const DEFAULTS: Readonly<Record<RoleName, Choice>> = {
  researcher: role('haiku', 'medium'),
  explorer: role('haiku', 'medium'),
  builder: role('sonnet', 'medium'),
  'doc-reviewer': role('opus', 'high'),
  'design-reviewer': role('opus', 'high'),
  'code-reviewer': role('opus', 'high'),
  'ship-verifier': role('sonnet', 'medium'),
};

export const PRESETS: Readonly<
  Record<'default' | 'lean' | 'max', Readonly<Record<RoleName, Choice>>>
> = {
  default: DEFAULTS,
  lean: {
    ...DEFAULTS,
    'doc-reviewer': role('sonnet', 'high'),
    'design-reviewer': role('sonnet', 'high'),
    'code-reviewer': role('sonnet', 'high'),
  },
  max: {
    ...DEFAULTS,
    builder: role('opus', 'high'),
    'doc-reviewer': role('fable', 'high'),
    'design-reviewer': role('fable', 'high'),
    'code-reviewer': role('fable', 'high'),
    'ship-verifier': role('opus', 'medium'),
  },
};

export type First = {
  readonly provider: string;
  readonly model: string;
  readonly settings?: string | null;
};

export type Outside = {
  readonly role: RoleName;
  readonly provider: string;
  readonly model: string;
  readonly required: boolean;
  readonly settings?: string | null;
};

export type Row = Choice & {
  readonly role: RoleName;
  readonly source: 'default' | 'config';
  readonly first?: First;
  readonly outside?: readonly Outside[];
};
