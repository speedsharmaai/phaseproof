export { hookConfigFiles, hostsFile, hostsOther, installedFiles } from './host-record';
export { installedHosts, readHosts, type HostRecord, type InstalledFile } from './host-record';
export { changedLocked, isTooLongToLock, lockedDigest } from './locks';
export { findPluginRoot, PLUGIN_ROOT, pluginFile } from './plugin-files';
export { currentPhase, findRoot, isActive, loadApproval, loadConfig, loadState } from './records';
export {
  gateRuns,
  lockedDigests,
  lockedTests,
  phaseDir,
  phaseDirs,
  proofRequired,
  scopeBudget,
  scopeChanged,
  scopeHash,
  scopeMatches,
  scopeText,
  simZone,
} from './scope';
export { documentText, longDocument } from './documents';
export { changedSim, simDigests } from './sim';
export { allowProvider, removeProvider } from './providers/allow';
export { allowState, readAllowed } from './providers/allowed';
export { bumpCount, gitAsked, gitCount } from './providers/counts';
export { allowFile, ledgerFile, lockFile } from './providers/files';
export { appendLedger, readLedger } from './providers/ledger';
export { loadProviders, providerRows } from './providers/load';
export { assertWritable, reasonOf } from './providers/writable';
export { configChanged, configHash, configWhat } from './config-hash';
export { appliedFile, appliedFor, appliedState, readApproval } from './roles/applied';
export { roleCall, unsignedStart } from './roles/applied';
export { firstClosed, firstEntry, reviewRole } from './roles/first';
export { loadRoles, readRolesSection } from './roles/load';
