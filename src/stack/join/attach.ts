// Adds evidence to the entries of a service, making one in the folder when there is none.
import { kindOf } from '../table';
import type { Deployed, Evidence } from './entry';
import type { Registry, Slot } from './registry';

export const RANK = { guess: 1, known: 2, own: 3 } as const;

export type Claim = { readonly kind: string | undefined; readonly rank: number };

// A surer source overrules what an entry was taken to be.
export const raise = (registry: Registry, slot: Slot, { kind, rank }: Claim): void => {
  if (kind && rank > registry.factsOf(slot).rank) registry.learn(slot, { kind, rank });
};

export type Attach = {
  readonly name: string;
  readonly folder: string;
  readonly evidence: readonly Evidence[];
  // What the file itself says it is, which the table overrules.
  readonly kind?: string;
  readonly rank?: number;
  readonly display?: string | undefined;
  readonly service?: Deployed;
};

const claimOf = ({ name, kind, rank }: Attach): Claim => {
  const known = kindOf(name);
  return known ? { kind: known, rank: RANK.known } : { kind, rank: rank ?? RANK.guess };
};

export const attach = (registry: Registry, wanted: Attach): Slot[] => {
  const { name, folder, evidence, display, service } = wanted;
  const found = registry.find(name, folder);
  const targets = found.length ? found : [registry.make(name, folder)];
  const claim = claimOf(wanted);
  for (const slot of targets) {
    raise(registry, slot, claim);
    if (display) registry.learn(slot, { display });
    if (service) registry.learn(slot, { service });
    for (const each of evidence) registry.add(slot, each);
  }
  return targets;
};
