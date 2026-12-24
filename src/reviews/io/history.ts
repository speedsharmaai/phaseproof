import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { isOneOf, sha256 } from '../../kernel';
import { readText, toProjectPath } from '../../kernel/io';
import { padPhase, ppPath } from '../../phase';
import { appliedFor, isActive } from '../../phase/io';
import { entriesIn, KINDS, REVIEWER_OF, type Entry, type ReviewKind } from '../history';
import { parseVerdict } from '../verdict';

const REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-(docs|code|design)\.md$/;

export const historyFile = (root: string): string => ppPath(root, 'runs', 'reviews.jsonl');

export const readHistory = (root: string): Entry[] => entriesIn(readText(historyFile(root)) ?? '');

type ReviewFile = { readonly phase: string; readonly kind: ReviewKind };

// The review a path names, in a project phaseproof is on in.
const savedReview = (root: string, file: unknown): ReviewFile | null => {
  const path = toProjectPath(root, String(file ?? ''));
  const found = path ? REVIEW.exec(path) : null;
  if (!found || !isActive(root)) return null;
  const [, phase = '', kind] = found;
  return padPhase(phase) === phase && isOneOf(KINDS, kind) ? { phase, kind } : null;
};

const append = (root: string, entry: Readonly<Record<string, unknown>>): void => {
  mkdirSync(dirname(historyFile(root)), { recursive: true });
  const existing = readText(historyFile(root)) ?? '';
  const gap = existing && !existing.endsWith('\n') ? '\n' : '';
  appendFileSync(historyFile(root), `${gap}${JSON.stringify(entry)}\n`);
};

// Notes a saved review once, however often the same text is saved.
export const recordHistory = (root: string, file: unknown): boolean => {
  const saved = savedReview(root, file);
  if (!saved) return false;
  const { phase, kind } = saved;
  const text = readText(ppPath(root, 'reviews', `phase-${phase}-${kind}.md`));
  if (!text || !text.trim()) return false;
  const review = sha256(text);
  const isSame = (entry: Entry) =>
    entry.review === review && entry.phase === phase && entry.kind === kind;
  if (readHistory(root).some(isSame)) return false;
  const { pass, blockers } = parseVerdict(text);
  const verdict = pass ? 'PASS' : 'FAIL';
  const at = new Date().toISOString();
  const applied = appliedFor(root, REVIEWER_OF[kind], phase);
  append(root, { phase, kind, verdict, blockers: blockers.length, at, review, ...applied });
  return true;
};
