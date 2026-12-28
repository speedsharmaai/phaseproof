// What has to be true of a phase before its approval can be written.
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { sha256 } from '../../kernel';
import { readText } from '../../kernel/io';
import { lockIssues } from '../../gate/io';
import { reviewFile, SCOPE_LINES, scopeField, type Outside, type Roles } from '../../phase';
import {
  allowState,
  loadProviders,
  lockedTests,
  longDocument,
  scopeHash,
  scopeText,
} from '../../phase/io';
import { judgeOutside } from '../../reviews/io';
import { ProofRefusal } from '../../sim';
import type { Signature } from '../../sim/io';
import { Refusal, refuse } from '../refusal';
import { firstSeen, hostsInPlace, oneFolder, passedReview, rolesInOrder } from './require';
import type { Tools } from './tools';

const phaseFolder = (root: string, phase: string): string => {
  const dir = oneFolder(root, phase);
  if (!dir || !existsSync(join(dir, 'scope.md'))) {
    return refuse(`write phases/phase-${phase}-<name>/scope.md first`);
  }
  const long = longDocument(dir);
  if (long !== null) refuse(`${basename(dir)}/${long} is over 10 MB. Cut it down first`);
  return dir;
};

export type Docs = { readonly existing: string | null; readonly hash: string | null };

const docsOf = (root: string, phase: string, quick: boolean): Docs => {
  const existing = readText(reviewFile(root, phase, 'docs'));
  const review = { phase, kind: 'docs' };
  const text = quick ? existing : passedReview(root, review);
  if (!quick && text !== null) firstSeen(root, review, { text });
  return { existing, hash: text ? sha256(text) : null };
};

const lockable = (root: string, phase: string): readonly string[] => {
  const [issue] = lockIssues(root, phase);
  if (issue !== undefined) refuse(issue);
  return lockedTests(root, phase);
};

const proofFor = (root: string, phase: string, sign: Tools['signProof']): Signature | null => {
  const word = (scopeField(scopeText(root, phase), SCOPE_LINES.proof) ?? 'none').toLowerCase();
  if (word === 'none') return null;
  if (word !== 'required') refuse('**Proof:** in scope.md must say "required" or "none"');
  try {
    return sign(root);
  } catch (error) {
    throw error instanceof ProofRefusal ? new Refusal(error.message) : error;
  }
};

const isAllowed = (root: string, name: string): boolean => {
  const provider = loadProviders(root).providers[name];
  return provider !== undefined && allowState(root, provider, name) === 'allowed';
};

const allowed = (root: string, outside: readonly Outside[]): void => {
  const refused = outside.find((o) => o.required && !isAllowed(root, o.provider));
  if (refused) {
    refuse(
      `required outside reviewer ${refused.provider} is not allowed. The owner runs /phaseproof:allow ${refused.provider} first`,
    );
  }
};

const docsSeen = (root: string, phase: string, reviewers: readonly Outside[]): void => {
  if (!reviewers.length) return;
  const judging = { phase, kind: 'docs', fingerprint: scopeHash(root, phase) };
  const [failure] = judgeOutside(root, judging, reviewers).failures;
  if (failure !== undefined) refuse(failure);
};

export type Ready = {
  readonly docs: Docs;
  readonly locked: readonly string[];
  readonly proof: Signature | null;
  readonly roles: Roles;
  readonly docsOutside: readonly Outside[];
};

type Asked = { readonly root: string; readonly phase: string; readonly quick: boolean };

export const signable = ({ root, phase, quick }: Asked, tools: Tools): Ready => {
  const dir = phaseFolder(root, phase);
  hostsInPlace(root, tools.hostProblems);
  const docs = docsOf(root, phase, quick);
  if (existsSync(join(dir, 'screens.md'))) passedReview(root, { phase, kind: 'design' });
  const locked = lockable(root, phase);
  const proof = proofFor(root, phase, tools.signProof);
  const roles = rolesInOrder(root);
  allowed(root, roles.outside);
  const docsOutside = roles.outside.filter((o) => o.role === 'doc-reviewer');
  if (!quick) docsSeen(root, phase, docsOutside);
  return { docs, locked, proof, roles, docsOutside };
};
