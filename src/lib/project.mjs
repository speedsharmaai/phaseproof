// The names other files still take from here. Each lives in kernel/ or phase/ now, and this file
// goes when the last of those files has moved.
export { foldName as fold, samePath, sha256, visibleText } from '../kernel/index.ts';
export { ensureLine, exactCase, gitHead, linkedPath, readJson, readText, toProjectPath, writeJson, writeTarget } from '../kernel/io/index.ts';
export { approvalFile, blockFile, CONFIG_KEYS, DEFAULT_CONFIG, DIR, gateFile, inStateDir, padPhase, ppPath, reviewFile, runFile, SCOPE_LINES, scopeCommands, scopeField, scopeList, SIM_DIR, simHash } from '../phase/index.ts';
export { changedLocked, changedSim, configChanged, configHash, configWhat, currentPhase, findRoot, gateRuns, isActive, loadConfig, loadState, lockedDigest, lockedDigests, lockedTests, phaseDir, phaseDirs, proofRequired, scopeBudget, scopeChanged, scopeHash, scopeMatches, scopeText, simDigests, simZone } from '../phase/io/index.ts';
