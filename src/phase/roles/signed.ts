// The roles as an approval signs them, and reading them back.
import { isOneOf, isRecord } from '../../kernel';
import { EFFORTS, MODELS, ROLES, type Choice, type Row, type RoleName } from './table';

// One list per role, kept this shape because its hash is in every approval.
export const signedRoles = (table: readonly Row[]): unknown[] =>
  table.map(({ role, model, effort, outside, first }) => {
    const others = outside?.length
      ? [outside.map((o) => [o.provider, o.model, o.required, o.settings])]
      : [];
    const row = [role, model, effort, ...others];
    if (!first) return row;
    const reviewer = [first.provider, first.model, first.settings];
    return [...(others.length > 0 ? row : [...row, []]), reviewer];
  });

export const isChoice = (row: unknown): row is Choice =>
  isRecord(row) && isOneOf(MODELS, row['model']) && isOneOf(EFFORTS, row['effort']);

export const signedRow = (approval: unknown, role: string): Choice | null => {
  const rows = isRecord(approval) ? approval['roles'] : null;
  if (!Array.isArray(rows)) return null;
  const row: unknown = rows.find((entry) => isRecord(entry) && entry['role'] === role);
  return isChoice(row) ? row : null;
};

const PLUGIN_AGENT = /^phaseproof:([a-z-]+)$/;

export const roleForAgent = (agent: unknown): RoleName | null => {
  const name = PLUGIN_AGENT.exec(String(agent ?? ''))?.[1];
  return isOneOf(ROLES, name) ? name : null;
};

// These start before there is a signature, to make what gets signed.
export const BEFORE_SIGNATURE: readonly string[] = ['doc-reviewer', 'design-reviewer'];
