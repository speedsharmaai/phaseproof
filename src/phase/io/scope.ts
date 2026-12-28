import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { foldName, readOrDefault } from '../../kernel';
import { isDirectory } from '../../kernel/io';
import { ppPath } from '../files';
import { scopeHashesOf, type ScopeHashes, type Signed } from '../hashes';
import { SCOPE_FILES, SCOPE_LINES, SIM_DIR } from '../names';
import { budgetOf, scopeCommands, scopeField, scopeList, type Budget } from '../scope';
import { documentText, longDocument } from './documents';
import { lockedDigest } from './locks';
import { currentPhase, loadApproval } from './records';
import { simDigests } from './sim';

export const phaseDirs = (root: string, phase: string): string[] => {
  const base = join(root, 'phases');
  if (!isDirectory(base)) return [];
  return readdirSync(base)
    .sort()
    .filter((name) => name === `phase-${phase}` || name.startsWith(`phase-${phase}-`))
    .map((name) => join(base, name))
    .filter(isDirectory);
};

export const phaseDir = (root: string, phase: string): string | null =>
  phaseDirs(root, phase)[0] ?? null;

export const scopeText = (root: string, phase: string): string => {
  const folder = phaseDir(root, phase);
  return folder ? documentText(join(folder, 'scope.md')) : '';
};

export const gateRuns = (root: string, phase: string): string[] =>
  scopeCommands(scopeText(root, phase), SCOPE_LINES.gateRuns);

export const scopeBudget = (root: string, phase: string): Budget | null =>
  budgetOf(scopeField(scopeText(root, phase), SCOPE_LINES.budget) ?? '');

export const lockedTests = (root: string, phase: string): string[] =>
  [...new Set(scopeList(scopeText(root, phase), SCOPE_LINES.lockedTests))].sort();

export const lockedDigests = (root: string, phase: string): Record<string, string> =>
  Object.fromEntries(lockedTests(root, phase).map((path) => [path, lockedDigest(root, path)]));

export const proofRequired = (root: string, phase: string): boolean => {
  const value = scopeField(scopeText(root, phase), SCOPE_LINES.proof) ?? '';
  return value.toLowerCase() === 'required';
};

const signedParts = (root: string, phase: string): Signed | null => {
  const folder = phaseDir(root, phase);
  // A document that is too long has no hash, so it is never the one that was signed.
  if (!folder || longDocument(folder) !== null) return null;
  return {
    docs: SCOPE_FILES.map((name) => ({ name, text: documentText(join(folder, name)) })),
    locked: lockedTests(root, phase).map((path) => ({ path, digest: lockedDigest(root, path) })),
    sim: proofRequired(root, phase) ? simDigests(root) : null,
  };
};

const scopeHashes = (root: string, phase: string): ScopeHashes | null => {
  const signed = signedParts(root, phase);
  return signed && scopeHashesOf(signed);
};

export const scopeHash = (root: string, phase: string): string | null =>
  scopeHashes(root, phase)?.folded ?? null;

export const scopeMatches = (root: string, phase: string, hash: unknown): boolean => {
  const now = scopeHashes(root, phase);
  return hash === now?.folded || hash === now?.raw;
};

export const scopeChanged = (root: string, phase: string): boolean => {
  const signed = loadApproval(root, phase)?.scopeHash;
  return Boolean(signed) && !scopeMatches(root, phase, signed);
};

const approvedAs = (root: string, phase: string): boolean => {
  const names = readOrDefault(() => readdirSync(ppPath(root, 'approvals')), []);
  const isFor = (name: string): boolean =>
    /^phase-\d{1,3}\.json$/.test(name) && Number(name.slice(6, -5)) === Number(phase);
  return names.some(isFor);
};

// 'open': a proof phase that is not approved yet, where sim/ may be written. 'signed': one that is,
// where it may not. null: sim/ is ordinary code.
export const simZone = (
  root: string,
  relativePath: string,
  phase: string | null = currentPhase(root),
): 'open' | 'signed' | null => {
  const [first = ''] = foldName(relativePath).split('/');
  if (!phase || first !== SIM_DIR || !proofRequired(root, phase)) return null;
  if (approvedAs(root, phase)) return 'signed';
  return relativePath.split('/')[0] === SIM_DIR ? 'open' : null;
};
