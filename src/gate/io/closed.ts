// Why code is closed in this project, or null while it is open.
import { existsSync } from 'node:fs';
import { isRecord } from '../../kernel';
import { readSettings } from '../../kernel/io';
import { approvalFile, blockFile, gateFile } from '../../phase';
import {
  changedLocked,
  changedSim,
  configChanged,
  configWhat,
  currentPhase,
  loadApproval,
  scopeChanged,
} from '../../phase/io';
import type { Closed } from '../refusal';

const staleScope = (root: string, phase: string): Closed => {
  const approval = readSettings(approvalFile(root, phase), {});
  const facts = {
    phase,
    isQuick: isRecord(approval) && approval['size'] === 'quick',
    lockedTests: changedLocked(root, phase),
    simFiles: changedSim(root, phase),
  };
  return { kind: 'scope-changed', facts };
};

const sinceApproval = (root: string, phase: string): Closed | null => {
  if (scopeChanged(root, phase)) return staleScope(root, phase);
  if (configChanged(root, phase)) {
    return { kind: 'config-changed', facts: { phase, what: configWhat(root) } };
  }
  if (existsSync(gateFile(root, phase))) return { kind: 'gate-passed', facts: { phase } };
  return null;
};

export const closedState = (root: string): Closed | null => {
  const phase = currentPhase(root);
  if (!phase) return { kind: 'no-phase', facts: {} };
  if (!existsSync(approvalFile(root, phase))) return { kind: 'not-approved', facts: { phase } };
  // It says nothing about what was approved, so it approves nothing.
  if (!loadApproval(root, phase)) return { kind: 'approval-damaged', facts: { phase } };
  if (existsSync(blockFile(root, phase))) return { kind: 'blocked', facts: { phase } };
  return sinceApproval(root, phase);
};
