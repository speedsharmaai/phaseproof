import { fingerprintOf, docsRecordFile, reviewRecordFile } from './drift.mjs';
import { hostsOther } from './install.mjs';
import { readLedger } from './providers.mjs';
import { readJson, sha256 } from './project.mjs';
import { loadRoles } from './roles.mjs';

const ROLE = { docs: 'doc-reviewer', code: 'code-reviewer' };
const baseOf = (approval) => approval?.base ?? approval?.head ?? null;

export function firstEntry(root, kind) {
  const role = ROLE[kind];
  return role ? (loadRoles(root).table.find((r) => r.role === role)?.first ?? null) : null;
}

export function firstReviewer(root, kind) {
  const row = loadRoles(root).table.find((r) => r.role === ROLE[kind]);
  if (!row) return null;
  if (row.first) return { role: row.role, ...row.first, required: true, first: true };
  return hostsOther(root) ? { role: row.role, provider: 'claude', model: row.model, required: true, first: true } : null;
}

export const firstClosed = (root, rel) => {
  const m = /^\.phaseproof\/reviews\/phase-\d+-(docs|code)\.md$/.exec(rel);
  return Boolean(m && firstEntry(root, m[1]));
};

export const strictFirst = (root, kind) => hostsOther(root) || Boolean(firstEntry(root, kind));

const stale = (kind) => (kind === 'docs' ? 'the docs changed after the docs review. Run: phaseproof review docs' : 'code changed after the code review was saved. Run: phaseproof review code');

export function firstReview(root, phase, kind, text, approval) {
  const ledger = readLedger(root);
  if (!ledger.ok) return { ok: false, why: ledger.why };
  const review = sha256(text);
  const now = () => fingerprintOf(root, phase, kind, baseOf(approval));
  const fetched = ledger.entries.filter((e) => e.type === 'review' && e.slot === 'first' && e.phase === phase && e.kind === kind && e.review === review).at(-1);
  if (fetched) {
    const current = fetched.fingerprint === now();
    if (kind === 'code') return { ok: true, via: 'fetched', stale: current ? null : stale(kind) };
    return current ? { ok: true, via: 'fetched' } : { ok: false, why: stale(kind) };
  }
  if (!firstEntry(root, kind)) {
    const record = readJson(kind === 'docs' ? docsRecordFile(root, phase) : reviewRecordFile(root, phase), null);
    if (record?.review === review) {
      if (kind === 'code') return { ok: true, via: 'session' };
      return record.fingerprint === now() ? { ok: true, via: 'session' } : { ok: false, why: stale(kind) };
    }
  }
  return { ok: false, why: `it was not fetched by phaseproof: the script has no record of this file${firstEntry(root, kind) ? '' : ', and no session saved it with the Write or Edit tool'}. Run: phaseproof review ${kind}` };
}
