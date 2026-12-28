import { existsSync } from 'node:fs';
import { listed } from '../../../closing';
import { measure } from '../../../gate/io';
import { hostProblems } from '../../../install/io';
import { field, needed } from '../../../kernel';
import { readJson, readText } from '../../../kernel/io';
import {
  approvalFile,
  blockFile,
  describeRole,
  differsFromDefaults,
  gateFile,
  padPhase,
  reviewFile,
  runFile,
} from '../../../phase';
import {
  changedSim,
  configChanged,
  configWhat,
  installedHosts,
  loadRoles,
  lockedTests,
  phaseDir,
  proofRequired,
  scopeBudget,
  scopeChanged,
} from '../../../phase/io';
import { judgeProof } from '../../../proof/io';
import { parseVerdict } from '../../../reviews';
import { outsideLines } from '../../../reviews/io';
import { printed, type Outcome } from '../../outcome';
import { budgetLine, docsLine, hostsLine, phaseLine, staleScope } from '../../status-words';
import { requireActive } from '../context';

const approvalState = (root: string, phase: string, isApproved: boolean): string => {
  if (!isApproved) return 'no';
  if (scopeChanged(root, phase)) return staleScope(changedSim(root, phase));
  if (configChanged(root, phase)) return `stale, ${configWhat(root)} changed since approval`;
  return 'yes';
};

const verdictOf = (root: string, phase: string, kind: 'docs' | 'code') =>
  parseVerdict(readText(reviewFile(root, phase, kind)));

// As 1.0.4 read them: what has no length has not passed, and what cannot be asked throws.
const hasPassed = (results: unknown): boolean => {
  if (Array.isArray(results)) {
    return results.length > 0 && results.every((result) => needed(result, 'code') === 0);
  }
  if (Number(needed(results, 'length')) > 0) throw new TypeError('results.every is not a function');
  return false;
};

const standingLines = (root: string, phase: string): string[] => {
  const folder = phaseDir(root, phase);
  const docs = verdictOf(root, phase, 'docs');
  const code = verdictOf(root, phase, 'code');
  const run = readJson(runFile(root, phase), null);
  const isApproved = existsSync(approvalFile(root, phase));
  const size = field(readJson(approvalFile(root, phase), {}), 'size');
  const checks = run ? (hasPassed(field(run, 'results')) ? 'pass' : 'failing') : 'not run';
  return [
    phaseLine(phase, folder, size),
    docsLine(docs, size),
    `  approved     ${approvalState(root, phase, isApproved)}`,
    `  checks       ${checks}`,
    `  code review  ${code.pass ? 'pass' : code.reason}`,
    ...(proofRequired(root, phase) ? [`  proof        ${judgeProof(root, phase).state}`] : []),
    `  gate         ${existsSync(gateFile(root, phase)) ? 'passed' : 'open'}`,
  ];
};

const budgetLines = (root: string, phase: string): string[] => {
  const budget = scopeBudget(root, phase);
  const approval = readJson(approvalFile(root, phase), {});
  const base = field(approval, 'base') ?? field(approval, 'head') ?? null;
  const used = budget && base ? measure(root, base) : null;
  return budget && used ? [budgetLine(budget, used)] : [];
};

const rolesLines = (root: string): string[] => {
  const roles = loadRoles(root);
  const custom = roles.present ? differsFromDefaults(roles.table) : [];
  return custom.length ? [`  roles        ${custom.map(describeRole).join(', ')}`] : [];
};

const hostsLines = (root: string): string[] => {
  const installed = installedHosts(root);
  return installed.length ? [hostsLine(installed, hostProblems(root))] : [];
};

const blockedLines = (block: unknown): string[] =>
  block ? [`  BLOCKED      ${field(block, 'reason')}, waiting on the owner`] : [];

export const status = (root: string): Outcome => {
  const { phase } = requireActive(root);
  const standing = standingLines(root, phase);
  const block = readJson(blockFile(root, phase), null);
  const locked = lockedTests(root, phase);
  return printed(
    [
      ...standing,
      ...(locked.length ? [`  locked tests ${listed(locked, 5)}`] : []),
      ...budgetLines(root, phase),
      ...rolesLines(root),
      ...outsideLines(root, padPhase(phase)),
      ...hostsLines(root),
      ...blockedLines(block),
    ].join('\n'),
  );
};
