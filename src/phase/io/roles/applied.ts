import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { attempt } from '../../../kernel';
import { readSettings, readText } from '../../../kernel/io';
import { approvalFile, ppPath } from '../../files';
import { padPhase } from '../../names';
import { digestOfLines, lastStartOf, unsignedStartIn } from '../../roles/applied';
import { resolveRoles } from '../../roles/resolve';
import { BEFORE_SIGNATURE, roleForAgent, signedRow } from '../../roles/signed';
import type { Choice } from '../../roles/table';
import { readRolesSection } from './load';

export const appliedFile = (root: string): string => ppPath(root, 'runs', 'roles-applied.jsonl');

// Not loadApproval: that reads a file holding a list, or anything else that is not an approval, as no
// approval, and the config would then apply. Here such a file leaves the call as it came.
export const readApproval = (root: string, phase: string | null): unknown =>
  phase ? readSettings(approvalFile(root, phase), null) : null;

const configured = (root: string, role: string): Choice | null => {
  const section = readRolesSection(root);
  if (!section.present) return null;
  return resolveRoles(section.raw).table.find((row) => row.role === role) ?? null;
};

// What the approval signed, or the config where nothing is signed yet.
const runningRow = (root: string, role: string, phase: string | null): Choice | null => {
  if (BEFORE_SIGNATURE.includes(role)) return configured(root, role);
  const approval = readApproval(root, phase);
  return approval ? signedRow(approval, role) : configured(root, role);
};

// A failure here leaves the call changed, with only its record missing.
const appendOrSkip = (root: string, entry: Readonly<Record<string, unknown>>): void => {
  attempt(() => {
    mkdirSync(dirname(appliedFile(root)), { recursive: true });
    appendFileSync(appliedFile(root), `${JSON.stringify(entry)}\n`);
  });
};

const phaseOrNull = (phase: unknown): string | null => {
  const padded = attempt(() => padPhase(phase));
  return padded.ok ? padded.value : null;
};

type ToolInput = Readonly<Record<string, unknown>>;

type Call = { readonly phase?: unknown; readonly toolUseId?: unknown; readonly now?: Date };

type Started = {
  readonly at: string;
  readonly phase: string | null;
  readonly role: string;
  readonly input: ToolInput;
  readonly toolUseId: unknown;
};

// Writes the start down, and gives the call with what was signed for its role, or else what the
// config chose. Null leaves the call as it came.
const applyRow = (root: string, { at, phase, role, input, toolUseId }: Started) => {
  // The keys of a record keep this order.
  const start = { at, phase, role, agent: input['subagent_type'] };
  // An agent that needs a signature, started with no phase. Nothing is written in a project that
  // uses no roles.
  if (!phase && !BEFORE_SIGNATURE.includes(role)) {
    if (readRolesSection(root).present || existsSync(appliedFile(root))) {
      const ran = { model: input['model'] ?? null, effort: input['effort'] ?? null };
      appendOrSkip(root, { ...start, ...ran, applied: false, toolUseId });
    }
    return null;
  }
  const row = runningRow(root, role, phase);
  if (!row) return null;
  const { model, effort } = row;
  appendOrSkip(root, { ...start, model, effort, toolUseId });
  return { ...input, model, effort };
};

// The input an agent call goes out with, its model and effort set, or null to leave it alone.
export const roleCall = (
  root: string,
  toolInput: ToolInput | null | undefined,
  { phase = null, toolUseId = null, now = new Date() }: Call = {},
): ToolInput | null => {
  // Only phaseproof's own agents have a role.
  const role = roleForAgent(toolInput?.['subagent_type']);
  if (!role) return null;
  const at = now.toISOString();
  const input = { ...toolInput };
  return applyRow(root, { at, phase: phaseOrNull(phase), role, input, toolUseId });
};

const recordLines = (root: string): string[] =>
  (readText(appliedFile(root)) ?? '').split('\n').filter(Boolean);

export const appliedState = (
  root: string,
): { readonly appliedCount: number; readonly appliedDigest: string } => {
  const lines = recordLines(root);
  return { appliedCount: lines.length, appliedDigest: digestOfLines(lines) };
};

export const unsignedStart = (root: string, phase: string, approval: unknown): string | null =>
  unsignedStartIn(recordLines(root), approval, phase);

export const appliedFor = (root: string, role: string, phase: string | null): Choice | null => {
  const text = readText(appliedFile(root));
  return text === null ? null : lastStartOf(text, role, phase);
};
