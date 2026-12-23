// The names other files still take from here. Each moves to the folder that has it, and this file
// goes when the last one has.
import { sha256 } from '../kernel/index.ts';
import { approvalFile, ppPath } from '../phase/index.ts';
import { loadConfig } from '../phase/io/index.ts';
import { readJson } from '../kernel/io/index.ts';
import { loadRoles, signedRoles } from './roles.mjs';

export { foldName as fold, samePath, sha256, visibleText } from '../kernel/index.ts';
export { ensureLine, exactCase, gitHead, linkedPath, readJson, readText, toProjectPath, writeJson, writeTarget } from '../kernel/io/index.ts';
export { approvalFile, blockFile, CONFIG_KEYS, DEFAULT_CONFIG, DIR, gateFile, inStateDir, padPhase, ppPath, reviewFile, runFile, SCOPE_LINES, scopeCommands, scopeField, scopeList, SIM_DIR, simHash } from '../phase/index.ts';
export { changedLocked, changedSim, currentPhase, findRoot, gateRuns, isActive, loadConfig, loadState, lockedDigest, lockedDigests, lockedTests, phaseDir, phaseDirs, proofRequired, scopeBudget, scopeChanged, scopeHash, scopeMatches, scopeText, simDigests, simZone } from '../phase/io/index.ts';

export function configHash(root) {
  const { checks, docPaths } = loadConfig(root);
  const roles = loadRoles(root);
  return sha256(JSON.stringify(roles.present ? { checks, docPaths, roles: signedRoles(roles.table) } : { checks, docPaths }));
}

export const configWhat = (root) => (loadRoles(root).present ? 'checks, doc paths or roles' : 'checks or doc paths');

export function configChanged(root, phase) {
  const approval = readJson(approvalFile(root, phase), null);
  return Boolean(approval?.configHash) && approval.configHash !== configHash(root);
}
