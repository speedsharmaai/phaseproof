// What is read from the records under .phaseproof/. They accept whatever any version wrote: keys
// that are not known here are kept, and a value of the wrong shape counts as not written.
import { isRecord } from '../kernel';

export type Config = {
  readonly checks: readonly string[];
  readonly docPaths: readonly string[];
  readonly [key: string]: unknown;
};

export const DEFAULT_CONFIG: Config = {
  checks: [],
  docPaths: ['docs/', 'phases/', 'design/'],
};

const isTexts = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

export const parseConfig = (raw: unknown): Config => {
  const config: Config = { ...DEFAULT_CONFIG, ...(isRecord(raw) ? raw : {}) };
  return {
    ...config,
    checks: isTexts(config.checks) ? config.checks : [],
    docPaths: isTexts(config.docPaths) ? config.docPaths : DEFAULT_CONFIG.docPaths,
  };
};

// The number of the phase the state names, or null.
export const phaseOfState = (raw: unknown): string | null => {
  const phase = isRecord(raw) ? raw['phase'] : null;
  return typeof phase === 'string' && /^\d{1,3}$/.test(phase) ? phase : null;
};

// Every field may be missing, and is checked where it is used.
export type Approval = {
  readonly scopeHash?: unknown;
  readonly configHash?: unknown;
  readonly locked?: unknown;
  readonly proof?: unknown;
  readonly [key: string]: unknown;
};

// The files a phase may change. `any` is no limit.
export type Touches = readonly string[] | 'any';

export type Reader = { readonly path: string; readonly reason: string | null };

const isPath = (value: unknown): value is string => typeof value === 'string' && value !== '';

const isTouches = (value: unknown): value is Touches =>
  value === 'any' || (Array.isArray(value) && value.length > 0 && value.every(isPath));

const isReader = (value: unknown): value is Reader =>
  isRecord(value) &&
  isPath(value['path']) &&
  (value['reason'] === null || typeof value['reason'] === 'string');

// Each may be left out. One that is there in another shape says nothing about what was approved.
const hasBadLines = (approval: Readonly<Record<string, unknown>>): boolean => {
  const { touches, usedBy } = approval;
  if (Object.hasOwn(approval, 'touches') && !isTouches(touches)) return true;
  return Object.hasOwn(approval, 'usedBy') && !(Array.isArray(usedBy) && usedBy.every(isReader));
};

export const parseApproval = (raw: unknown): Approval | null =>
  isRecord(raw) && !hasBadLines(raw) ? raw : null;

export const touchesOf = (approval: Approval | null): Touches | null => {
  const touches = approval?.['touches'];
  return isTouches(touches) ? touches : null;
};

export const usedByOf = (approval: Approval | null): readonly Reader[] | null => {
  const usedBy = approval?.['usedBy'];
  return Array.isArray(usedBy) && usedBy.every(isReader) ? usedBy : null;
};

// A list counts as keyed too, as it did before there were parsers.
const asKeyed = (value: unknown): Readonly<Record<string, unknown>> | null =>
  value && typeof value === 'object' ? Object.fromEntries(Object.entries(value)) : null;

export const lockedOf = (approval: Approval | null): Readonly<Record<string, unknown>> | null =>
  asKeyed(approval?.locked);

export const signedSimOf = (
  approval: Approval | null,
): Readonly<Record<string, unknown>> | null => {
  const proof = asKeyed(approval?.proof);
  return asKeyed(proof?.['files']);
};
