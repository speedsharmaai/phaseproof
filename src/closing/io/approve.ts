import { existsSync, rmSync } from 'node:fs';
import { field } from '../../kernel';
import { gitHead, readGit, readJson, writeJson } from '../../kernel/io';
import { approvalFile, blockFile, type Outside } from '../../phase';
import {
  appliedFor,
  appliedState,
  configHash,
  gateRuns,
  installedHosts,
  loadApproval,
  loadConfig,
  lockedDigests,
  scopeBudget,
  scopeHash,
  scopeMatches,
} from '../../phase/io';
import { describeOutside } from '../../reviews/io';
import { openingNotes, planNotes, roleNotes, type Opening } from '../approval-notes';
import { approveOptions, type ApproveOptions } from '../options';
import { proofNote } from '../proof-note';
import { refuse } from '../refusal';
import { removalAllowance } from './require';
import { signedLines } from './scope-lines';
import { signable, type Ready } from './signable';
import type { Project, Tools } from './tools';
import { addUnionMerge } from './union';

const changedWithoutReview = (
  root: string,
  { phase, quick }: ApproveOptions,
  { previous, docs }: { readonly previous: unknown; readonly docs: string | null },
): void => {
  const signed = field(previous, 'scopeHash');
  if (quick || !signed || scopeMatches(root, phase, signed)) return;
  if (field(previous, 'docsReview') === docs) {
    refuse(`phase ${phase} scope changed since the last approval. Get a fresh docs review first.`);
  }
};

const rolesSigned = (root: string, phase: string, { roles }: Ready): object => {
  if (!roles.present) return {};
  const table = roles.table.map(({ role, model, effort }) => ({ role, model, effort }));
  return { roles: table, ...appliedState(root) };
};

type Stamp = ApproveOptions & { readonly previous: unknown; readonly isLost: boolean };

// Read before anything is written, so a read that fails leaves the project as it was.
const standing = (root: string, { phase, newBase, previous }: Stamp) => {
  const scopeHashNow =
    scopeHash(root, phase) ?? refuse(`the documents of phase ${phase} could not be read`);
  const head = gitHead(root);
  const base = newBase ? head : (field(previous, 'base') ?? field(previous, 'head') ?? head);
  return { scope: scopeHashNow, head, base };
};

type Standing = ReturnType<typeof standing> & {
  readonly stamp: Stamp;
  readonly lines: ReturnType<typeof signedLines>;
};

// The order of the keys is part of the record: its hash is in every proof.
const approvalRecord = (root: string, { stamp, lines, ...at }: Standing, ready: Ready) => {
  const { scope, head, base } = at;
  const { phase, quick } = stamp;
  const hosts = installedHosts(root);
  const { proof, roles, docs } = ready;
  return {
    phase,
    approvedAt: new Date().toISOString(),
    head,
    base,
    size: quick ? 'quick' : 'full',
    scopeHash: scope,
    docsReview: docs.hash,
    configHash: configHash(root),
    ...rolesSigned(root, phase, ready),
    ...(roles.outside.length ? { outside: roles.outside } : {}),
    locked: lockedDigests(root, phase),
    ...(proof ? { proof: { files: proof.files, docker: proof.docker } } : {}),
    ...(hosts.length ? { hosts } : {}),
    ...lines.signed,
  };
};

const unblock = (root: string, phase: string): boolean => {
  const isBlocked = existsSync(blockFile(root, phase));
  if (isBlocked) rmSync(blockFile(root, phase));
  return isBlocked;
};

const gitNote = (root: string): string | null => {
  if (gitHead(root) !== null) return null;
  const inRepo = readGit(root, ['rev-parse', '--is-inside-work-tree']) === 'true';
  const off =
    'so the shell guard, the test comparison, the budget and the "code changed after review" check are off';
  return inRepo
    ? `The repository has no commits yet, ${off}. Commit once and approve again.`
    : `This project is not a git repository, ${off}. Run git init, commit once and approve again.`;
};

const opening = (
  root: string,
  { phase, quick, previous, isLost }: Stamp,
  { docs, locked }: Ready,
): Opening => {
  const before = field(previous, 'locked');
  return {
    noGit: gitNote(root),
    isLost,
    quick,
    existingDocs: docs.existing,
    allowance: removalAllowance(root, phase),
    locked,
    wasLocked: before && typeof before === 'object' ? Object.keys(before) : [],
  };
};

const rolesTold = (root: string, { phase, quick }: Stamp, { roles, docsOutside }: Ready) => {
  if (!roles.present) return [];
  const signedNow: readonly Outside[] = roles.outside.filter(
    (o) => !quick || o.role !== 'doc-reviewer',
  );
  return roleNotes({
    quick,
    table: roles.table,
    used: quick ? null : appliedFor(root, 'doc-reviewer', phase),
    described: signedNow.map((o) => describeOutside(root, o)),
    docsOutside,
  });
};

const told = (root: string, stamp: Stamp, ready: Ready): readonly string[] => [
  ...openingNotes(opening(root, stamp, ready)),
  ...rolesTold(root, stamp, ready),
  ...planNotes({
    config: loadConfig(root),
    runs: gateRuns(root, stamp.phase),
    budget: scopeBudget(root, stamp.phase),
  }),
];

export const approvePhase = (
  { root, current }: Project,
  args: readonly string[],
  tools: Tools,
): void => {
  const options = approveOptions(args, current);
  const { phase } = options;
  const isLost = existsSync(approvalFile(root, phase)) && !loadApproval(root, phase);
  // A damaged record says nothing about what was approved, so nothing is carried over from it.
  const previous = isLost ? null : readJson(approvalFile(root, phase), null);
  const stamp = { ...options, previous, isLost };
  const ready = signable({ root, ...options }, tools);
  changedWithoutReview(root, options, { previous, docs: ready.docs.hash });
  const at = standing(root, stamp);
  const before = { stamp, ...at, lines: signedLines(root, { phase, base: at.base }) };
  addUnionMerge(root);
  writeJson(approvalFile(root, phase), approvalRecord(root, before, ready));
  const cleared = unblock(root, phase) ? ' Block cleared.' : '';
  const notes = [...told(root, stamp, ready), ...before.lines.notes].map((note) => ` ${note}`);
  tools.out(`phase ${phase} approved. Code is open for this phase.${cleared}${notes.join('')}`);
  if (ready.proof) tools.out(proofNote(ready.proof));
};
