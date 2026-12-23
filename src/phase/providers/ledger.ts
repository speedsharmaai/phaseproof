// The record of outside reviews: one JSON line each, chained by hash so an edit shows.
import { isRecord, parseJson, readOrDefault, sha256 } from '../../kernel';

export type LedgerEntry = Readonly<Record<string, unknown>>;

export type Ledger =
  | { readonly ok: true; readonly entries: readonly LedgerEntry[]; readonly head: string }
  | {
      readonly ok: false;
      readonly why: string;
      readonly entries: readonly LedgerEntry[];
      readonly head: string;
    };

const broken = (why: string, head: string): Ledger => ({
  ok: false,
  why:
    `the record of outside reviews was changed outside phaseproof (${why}). The owner runs ` +
    'phaseproof allow <provider> to start it again',
  entries: [],
  head,
});

type Link = { readonly entry: LedgerEntry } | { readonly why: string };

const linkAt = (line: string, at: number, previous: string): Link => {
  const parsed = readOrDefault(() => ({ entry: parseJson(line) }), null);
  if (!parsed) return { why: `line ${at + 1} cannot be read` };
  const { entry } = parsed;
  if (!isRecord(entry) || entry['prev'] !== previous) {
    return { why: `line ${at + 1} does not follow line ${at}` };
  }
  return { entry };
};

// `anchor` is the count and last hash that `allow` keeps beside the record.
const checkAnchor = (chain: Ledger, count: number, anchor: unknown): Ledger => {
  const expected = isRecord(anchor) ? anchor : {};
  if (count === expected['count'] && chain.head === expected['head']) return chain;
  return broken(`${count} lines found, ${expected['count']} expected`, chain.head);
};

export const readChain = (lines: readonly string[], anchor: unknown): Ledger => {
  const entries: LedgerEntry[] = [];
  const hashes = [''];
  for (const [at, line] of lines.entries()) {
    const head = hashes.at(-1) ?? '';
    const link = linkAt(line, at, head);
    if ('why' in link) return broken(link.why, head);
    entries.push(link.entry);
    hashes.push(sha256(line));
  }
  const chain = { ok: true, entries, head: hashes.at(-1) ?? '' } as const;
  return checkAnchor(chain, lines.length, anchor);
};

export const reviewsOf = (
  entries: readonly LedgerEntry[],
  match: Readonly<Record<string, unknown>>,
): LedgerEntry[] =>
  entries.filter(
    (entry) =>
      entry['type'] === 'review' &&
      Object.entries(match).every(([key, value]) => entry[key] === value),
  );

// A first reviewer is recorded as `first:<provider>`, and allowed as the provider.
export const providerAsked = (provider: string): string => provider.replace(/^first:/, '');

export type ReviewKey = {
  readonly phase: string;
  readonly kind: string;
  readonly provider: string;
};

const sinceReset = (
  entries: readonly LedgerEntry[],
  { phase, kind, provider }: ReviewKey,
): readonly LedgerEntry[] => {
  const reset = entries.findLastIndex(
    (entry) =>
      entry['type'] === 'reset' &&
      entry['provider'] === providerAsked(provider) &&
      entry['phase'] === phase,
  );
  return reviewsOf(entries.slice(reset + 1), { phase, kind, provider });
};

export const lastAsked = (
  entries: readonly LedgerEntry[],
  key: ReviewKey,
  settings: unknown,
): LedgerEntry | undefined =>
  sinceReset(entries, key)
    .filter((entry) => entry['settings'] === settings)
    .at(-1);

export const roundsUsed = (entries: readonly LedgerEntry[], key: ReviewKey): number =>
  sinceReset(entries, key).length;
