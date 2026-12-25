// Whether an outside review on record counts for the gate, and if not, what is wrong with it.
import { sha256 } from '../kernel';
import { where, type LedgerEntry, type Provider } from '../phase';
import { verdictOf } from './verdict';

// A signed reviewer as the approval holds it, which can be anything once the file is edited.
export type StoredReviewer = {
  readonly provider: unknown;
  readonly model: unknown;
  readonly required: unknown;
  readonly settings?: unknown;
};

export type Provenance = {
  readonly reviewer: StoredReviewer;
  readonly kind: string;
  readonly last: LedgerEntry | undefined;
  readonly provider: Provider | undefined;
  // Asked only for a provider that exists and has a record.
  readonly isAllowed: () => boolean;
};

const changedSettings = (last: LedgerEntry, provider: Provider): string =>
  last['address'] === where(provider)
    ? 'was asked under other provider settings (headers, limits or key variable)'
    : `was asked at ${last['address']}, but the provider points at ${where(provider)}`;

// What is wrong with who was asked, or null when it was the signed reviewer.
export const askedProblem = ({
  reviewer,
  kind,
  last,
  provider,
  isAllowed,
}: Provenance): string | null => {
  const { provider: name, model, settings } = reviewer;
  if (!last) return `has not reviewed this ${kind}. Run: phaseproof review ${kind}`;
  if (!provider || !isAllowed()) {
    return `is not allowed now, or its settings changed. The owner runs: /phaseproof:allow ${name}`;
  }
  const again = `Run: phaseproof review ${kind}; if nothing changed since, the owner runs /phaseproof:allow ${name} first`;
  if (last['model'] !== model) {
    return `reviewed with model ${last['model']}, but ${model} is signed. ${again}`;
  }
  if (last['settings'] !== settings) {
    return `${changedSettings(last, provider)} than the signed ones. ${again}`;
  }
  return null;
};

export type StoredReview = {
  readonly reviewer: StoredReviewer;
  readonly kind: string;
  readonly last: LedgerEntry;
  readonly text: string | null;
  readonly fingerprint: string | null;
};

export type Finding = { readonly why: string | null; readonly warning: string | null };

const failing = (why: string): Finding => ({ why, warning: null });

export const nameOf = ({ required, provider, model }: StoredReviewer): string =>
  `${required ? 'required' : 'advisory'} outside reviewer ${provider} (${model})`;

const saidNo = (reviewer: StoredReviewer, text: string): Finding => {
  const { verdict, blockers } = verdictOf(text);
  if (verdict === 'PASS') return { why: null, warning: null };
  const first = blockers[0] ? `: ${blockers[0].trim()}` : '';
  const why = verdict === 'NONE' ? 'gave no VERDICT line' : `says FAIL${first}`;
  const shown = blockers.slice(0, 3).map((blocker) => blocker.trim());
  const said = verdict === 'NONE' ? 'nothing usable' : 'FAIL';
  const list = shown.length ? `: ${shown.join(' ; ')}` : '';
  const warning = reviewer.required ? null : `${nameOf(reviewer)} says ${said}${list}`;
  return { why, warning };
};

// What is wrong with the review that was saved.
export const savedFinding = ({
  reviewer,
  kind,
  last,
  text,
  fingerprint,
}: StoredReview): Finding => {
  if (!text || sha256(text) !== last['review']) {
    return failing(
      `its review file is missing or does not match what the script saved. Run: phaseproof review ${kind}; if that says nothing changed, the owner runs /phaseproof:allow ${reviewer.provider} to ask again`,
    );
  }
  if (last['fingerprint'] !== fingerprint) {
    return failing(`its review is older than the ${kind}. Run: phaseproof review ${kind}`);
  }
  return saidNo(reviewer, text);
};
