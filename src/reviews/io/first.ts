import { isRecord, sha256 } from '../../kernel';
import { readJson } from '../../kernel/io';
import { baseOf, docsRecordFile, fingerprintOf, reviewRecordFile } from '../../gate/io';
import { firstEntry, hostsOther, readLedger, reviewRole } from '../../phase/io';
import { fetchedEntry, notFetched, stale, type FirstReview } from '../first';

export type FirstReviewer = {
  readonly role: string;
  readonly provider: string;
  readonly model: string;
  readonly required: true;
  readonly first: true;
};

// The reviewer that is asked before any session: the one the owner named, and on a host that is
// not Claude, Claude itself.
export const firstReviewer = (root: string, kind: string): FirstReviewer | null => {
  const row = reviewRole(root, kind);
  if (!row) return null;
  const { role, first, model } = row;
  if (first) return { role, ...first, required: true, first: true };
  if (!hostsOther(root)) return null;
  return { role, provider: 'claude', model, required: true, first: true };
};

export const strictFirst = (root: string, kind: string): boolean =>
  hostsOther(root) || Boolean(firstEntry(root, kind));

type Candidate = {
  readonly phase: string;
  readonly kind: string;
  readonly review: string;
  // Asked for only when a record is compared with it, because it reads every changed file.
  readonly now: () => string | null;
};

// What the script's own record of this text says.
const fetched = (kind: string, entry: Readonly<Record<string, unknown>>, now: Candidate['now']) => {
  const current = entry['fingerprint'] === now();
  const via = 'fetched';
  if (kind === 'code') return { ok: true, via, stale: current ? null : stale(kind) } as const;
  return current ? ({ ok: true, via } as const) : ({ ok: false, why: stale(kind) } as const);
};

// What the record a session's file tool left says, or null when it is not about this text.
const saved = (root: string, { phase, kind, review, now }: Candidate): FirstReview | null => {
  const file = kind === 'docs' ? docsRecordFile(root, phase) : reviewRecordFile(root, phase);
  const record = readJson(file, null);
  if (!isRecord(record) || record['review'] !== review) return null;
  if (kind === 'code') return { ok: true, via: 'session' };
  return record['fingerprint'] === now()
    ? { ok: true, via: 'session' }
    : { ok: false, why: stale(kind) };
};

// Three answers: the script fetched it, a session saved it, or nothing knows it.
const lookUp = (
  root: string,
  entries: Parameters<typeof fetchedEntry>[0],
  asked: Candidate,
): FirstReview => {
  const { kind } = asked;
  const entry = fetchedEntry(entries, asked);
  if (entry) return fetched(kind, entry, asked.now);
  const hasFirst = Boolean(firstEntry(root, kind));
  const own = hasFirst ? null : saved(root, asked);
  return own ?? { ok: false, why: notFetched(kind, hasFirst) };
};

type PhaseReview = { readonly phase: string; readonly kind: string };
type Text = { readonly text: string; readonly approval: unknown };

export const firstReview = (
  root: string,
  { phase, kind }: PhaseReview,
  { text, approval }: Text,
): FirstReview => {
  const ledger = readLedger(root);
  if (!ledger.ok) return { ok: false, why: ledger.why };
  const now = () => fingerprintOf(root, phase, { kind, base: baseOf(approval) });
  return lookUp(root, ledger.entries, { phase, kind, review: sha256(text), now });
};
