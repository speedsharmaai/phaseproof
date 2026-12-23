// What the code or the docs looked like when a session saved a review of them.
import { rmSync } from 'node:fs';
import { isRecord, sha256 } from '../../kernel';
import { readText, toProjectPath, writeJson } from '../../kernel/io';
import { ppPath, reviewFile } from '../../phase';
import { isActive, loadApproval, scopeHash } from '../../phase/io';
import type { Fingerprint } from '../fingerprint';
import { codeFingerprint } from './fingerprint';

const CODE_REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-code\.md$/;
const DOCS_REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-docs\.md$/;

export const reviewRecordFile = (root: string, phase: string): string =>
  ppPath(root, 'runs', `phase-${phase}-code-review.json`);

export const docsRecordFile = (root: string, phase: string): string =>
  ppPath(root, 'runs', `phase-${phase}-docs-review.json`);

export const baseOf = (approval: unknown): unknown => {
  if (!isRecord(approval)) return null;
  return approval['base'] ?? approval['head'] ?? null;
};

// The phase whose review of this kind was just written, in a project phaseproof is on in.
const savedReview = (root: string, file: unknown, pattern: RegExp): string | null => {
  const path = toProjectPath(root, String(file ?? ''));
  const phase = path ? pattern.exec(path)?.[1] : undefined;
  return phase !== undefined && isActive(root) ? phase : null;
};

// A base that is not text has always stopped the whole hook here. See progress.md.
const shortened = (base: unknown): string => {
  if (typeof base === 'string' || Array.isArray(base)) return `${base.slice(0, 12)}`;
  throw new TypeError('the approval base is not text');
};

// `seen` is the code as it was when the reviewer was asked, if that was earlier.
export const recordReview = (
  root: string,
  file: unknown,
  seen: Fingerprint | null = null,
): boolean => {
  const phase = savedReview(root, file, CODE_REVIEW);
  if (phase === null) return false;
  const text = readText(reviewFile(root, phase, 'code'));
  const base = baseOf(loadApproval(root, phase));
  if (!text || !base) return false;
  const review = sha256(text);
  rmSync(reviewRecordFile(root, phase), { force: true });
  const fingerprint = seen ?? codeFingerprint(root, base);
  const record = { phase, recordedAt: new Date().toISOString(), base, review };
  const written = fingerprint
    ? { ...record, fingerprint }
    : {
        ...record,
        error: `git could not list the code that differs from the approval's base ${shortened(base)}`,
      };
  writeJson(reviewRecordFile(root, phase), written);
  return Boolean(fingerprint);
};

export const recordDocsReview = (root: string, file: unknown): boolean => {
  const phase = savedReview(root, file, DOCS_REVIEW);
  if (phase === null) return false;
  const text = readText(reviewFile(root, phase, 'docs'));
  const fingerprint = scopeHash(root, phase);
  if (!text || !fingerprint) return false;
  const record = { phase, recordedAt: new Date().toISOString(), review: sha256(text), fingerprint };
  writeJson(docsRecordFile(root, phase), record);
  return true;
};
