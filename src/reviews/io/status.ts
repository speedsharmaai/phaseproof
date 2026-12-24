// The outside reviewers as `status`, `approve` and `report` show them.
import { existsSync } from 'node:fs';
import { hostOf, reviewsOf, where, type Ledger, type LedgerEntry, type Outside } from '../../phase';
import { allowFile, allowState, loadProviders, loadRoles, readLedger } from '../../phase/io';
import { MAX_ROUNDS, plural } from '../outside';

const lastOf = (ledger: Ledger, phase: string, { role, provider }: Outside): string => {
  if (!ledger.ok) return 'record damaged';
  const kind = role === 'code-reviewer' ? 'code' : 'docs';
  const last = reviewsOf(ledger.entries, { phase, kind, provider }).at(-1);
  return last ? `${last['verdict']}, round ${last['round']}/${MAX_ROUNDS}` : 'not reviewed';
};

export const outsideLines = (root: string, phase: string): string[] => {
  const reviewers = loadRoles(root).outside;
  const ledger = readLedger(root);
  return reviewers.map((reviewer) => {
    const kind = reviewer.role === 'code-reviewer' ? 'code' : 'docs';
    const need = reviewer.required ? 'required' : 'advisory';
    return `  ${kind} review by ${reviewer.provider} (${need})  ${lastOf(ledger, phase, reviewer)}`;
  });
};

export const outsideReport = (root: string): string[] => {
  const ledger = readLedger(root);
  if (!ledger.ok) return [`Outside reviews: ${ledger.why}`];
  const groups = new Map<string, LedgerEntry[]>();
  for (const entry of reviewsOf(ledger.entries, {})) {
    const key = `${entry['phase']} ${entry['kind']} ${entry['provider']}`;
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }
  return [...groups].map(
    ([key, list]) =>
      `outside: phase ${key}: ${plural(list.length, 'review')}, last ${list.at(-1)?.['verdict']}`,
  );
};

export const describeOutside = (root: string, reviewer: Outside): string => {
  const { role, provider: name, model, required } = reviewer;
  const provider = loadProviders(root).providers[name];
  const state = provider ? allowState(root, provider, name) : 'unknown';
  const address = (): string | undefined => {
    if (!provider) return '?';
    return provider.kind === 'http' ? hostOf(provider) : `the command ${where(provider)}`;
  };
  const need = required ? 'required' : 'advisory';
  const note = state === 'allowed' ? '' : `, ${state.toUpperCase()}`;
  return `${role} + ${name} (${model}) at ${address()}, ${need}${note}`;
};

export const outsideInUse = (root: string): boolean =>
  existsSync(allowFile(root)) || loadRoles(root).outside.length > 0;
