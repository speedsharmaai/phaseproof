import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { attempt } from '../../../kernel';
import { readJson, readText } from '../../../kernel/io';
import { approvalFile, ppPath } from '../../files';
import { padPhase } from '../../names';
import { digestOfLines, lastStartOf, unsignedStartIn } from '../../roles/applied';
import { resolveRoles } from '../../roles/resolve';
import { BEFORE_SIGNATURE, roleForAgent, signedRow } from '../../roles/signed';
import type { Choice } from '../../roles/table';
import { readRolesSection } from './load';

export const appliedFile = (root: string): string => ppPath(root, 'runs', 'roles-applied.jsonl');

export const readApproval = (root: string, phase: string | null): unknown =>
  phase ? readJson(approvalFile(root, phase), null) : null;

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

type ToolInput = Readonly<Record<string, unknown>>;

type Call = { readonly phase?: unknown; readonly toolUseId?: unknown; readonly now?: Date };

type Started = { readonly role: string; readonly input: ToolInput; readonly at: string };

// An agent that needs a signature, started with no phase.
const noteUnphased = (root: string, started: Started, toolUseId: unknown): void => {
  if (!readRolesSection(root).present && !existsSync(appliedFile(root))) return;
  const { role, input, at } = started;
  appendOrSkip(root, {
    at,
    phase: null,
    role,
    agent: input['subagent_type'],
    model: input['model'] ?? null,
    effort: input['effort'] ?? null,
    applied: false,
    toolUseId,
  });
};

const phaseOrNull = (phase: unknown): string | null => {
  const padded = attempt(() => padPhase(phase));
  return padded.ok ? padded.value : null;
};

type Unsigned = Started & { readonly phase: string | null; readonly toolUseId: unknown };

// The call with what was signed for its role, or null where nothing says what that is.
const signedCall = (root: string, call: Unsigned): ToolInput | null => {
  const { role, input, at, phase, toolUseId } = call;
  const row = runningRow(root, role, phase);
  if (!row) return null;
  const { model, effort } = row;
  const agent = input['subagent_type'];
  appendOrSkip(root, { at, phase, role, agent, model, effort, toolUseId });
  return { ...input, model, effort };
};

type Asked = { readonly role: string; readonly input: ToolInput };

// Only phaseproof's own agents have a role.
const askedBy = (input: ToolInput | null | undefined): Asked | null => {
  const role = roleForAgent(input?.['subagent_type']);
  return role && input ? { role, input } : null;
};

// The input an agent call goes out with, its model and effort set, or null to leave it alone.
export const roleCall = (
  root: string,
  toolInput: ToolInput | null | undefined,
  { phase = null, toolUseId = null, now = new Date() }: Call = {},
): ToolInput | null => {
  const asked = askedBy(toolInput);
  if (!asked) return null;
  const current = phaseOrNull(phase);
  const started = { ...asked, at: now.toISOString() };
  if (!current && !BEFORE_SIGNATURE.includes(asked.role)) {
    noteUnphased(root, started, toolUseId);
    return null;
  }
  return signedCall(root, { ...started, phase: current, toolUseId });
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
