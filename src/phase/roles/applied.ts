// The record of agent starts, one JSON line each, and what it says about an approval.
import { isOneOf, isRecord, parseJson, readOrDefault, sha256 } from '../../kernel';
import { BEFORE_SIGNATURE, isChoice, signedRow } from './signed';
import { ROLES, type Choice } from './table';

export const digestOfLines = (lines: readonly string[]): string => sha256(lines.join('\n'));

// A damaged line is null.
const startIn = (line: string): Readonly<Record<string, unknown>> | null => {
  const entry = readOrDefault(() => parseJson(line), null);
  return isRecord(entry) ? entry : null;
};

const WORKING: readonly string[] = ROLES.filter((role) => !BEFORE_SIGNATURE.includes(role));

type Start = Readonly<Record<string, unknown>>;

const ran = ({ model, effort }: Start): string => `${model ?? 'none'}/${effort ?? 'none'}`;

const difference = (entry: Start, signed: Choice, phase: string): string | null => {
  const { role, model, effort } = entry;
  const wanted = `${signed.model}/${signed.effort}`;
  if (entry['phase'] !== phase) {
    return (
      `${role} was started for phase ${entry['phase'] ?? 'none'} (${ran(entry)}) but the ` +
      `approval signed ${wanted} for phase ${phase}`
    );
  }
  if (signed.model === model && signed.effort === effort) return null;
  return `${role} was started on ${model}/${effort} but the approval signed ${wanted}`;
};

const mismatch = (line: string, approval: unknown, phase: string): string | null => {
  const entry = startIn(line);
  const role = entry?.['role'];
  const signed = isOneOf(WORKING, role) ? signedRow(approval, role) : null;
  return entry && signed ? difference(entry, signed, phase) : null;
};

type Seen = { readonly count: number; readonly digest: unknown };

const seenBy = (approval: unknown): Seen | null => {
  if (!isRecord(approval) || !Array.isArray(approval['roles'])) return null;
  const count = approval['appliedCount'];
  if (typeof count !== 'number' || !Number.isInteger(count)) return null;
  return { count, digest: approval['appliedDigest'] };
};

// Why the starts since the approval do not match what it signed, or null.
export const unsignedStartIn = (
  lines: readonly string[],
  approval: unknown,
  phase: string,
): string | null => {
  const seen = seenBy(approval);
  if (!seen) return null;
  const isRewound =
    lines.length < seen.count ||
    (seen.digest && digestOfLines(lines.slice(0, seen.count)) !== seen.digest);
  if (isRewound) {
    return (
      `the record of agent starts (${lines.length} lines) no longer begins with the ` +
      `${seen.count} lines the approval saw: it was rewound or replaced`
    );
  }
  for (const line of lines.slice(seen.count)) {
    const found = mismatch(line, approval, phase);
    if (found) return found;
  }
  return null;
};

export const lastStartOf = (text: string, role: string, phase: string | null): Choice | null => {
  const starts = text.split('\n').map(startIn);
  const found = starts.findLast(
    (entry) => entry?.['role'] === role && entry['phase'] === phase && isChoice(entry),
  );
  return isChoice(found) ? { model: found.model, effort: found.effort } : null;
};
