// The entries of the map while they are put together: one for each service in each folder.
import { isRelated, isWithin } from '../folders';
import { KIND } from '../table';
import type { Evidence, EntryFacts } from './entry';

export type Slot = {
  readonly canon: string;
  readonly folder: string;
  readonly evidence: Map<string, Evidence>;
};

// These say where a service runs, and count wherever the file is.
export const DEPLOYMENT: ReadonlySet<string> = new Set(['compose', 'kubernetes', 'helm', 'broker']);

const NO_FACTS: EntryFacts = { kind: KIND.outsideApi, rank: 0 };

export type Registry = {
  readonly make: (name: string, folder: string) => Slot;
  // The one place that decides which folders speak of the same service.
  readonly find: (name: string, folder: string) => Slot[];
  readonly add: (slot: Slot, evidence: Evidence) => boolean;
  readonly factsOf: (slot: Slot) => EntryFacts;
  readonly learn: (slot: Slot, more: Partial<EntryFacts>) => void;
  readonly has: (name: string) => boolean;
  readonly all: () => Slot[];
};

// Code and env files count only for the folder they are in.
const addEvidence = (slot: Slot, evidence: Evidence): boolean => {
  const { type, file = '', line, root } = evidence;
  const isHere = isWithin(slot.folder, file) || (root ? isWithin(slot.folder, root) : false);
  if (!DEPLOYMENT.has(type) && !isHere) return false;
  const id = `${type}\0${evidence.file}\0${line}`;
  if (!slot.evidence.has(id)) slot.evidence.set(id, evidence);
  return true;
};

export const createRegistry = (): Registry => {
  const slots = new Map<string, Slot>();
  const byName = new Map<string, Slot[]>();
  const facts = new Map<Slot, EntryFacts>();
  const make = (name: string, folder: string): Slot => {
    const key = `${name}@${folder}`;
    const known = slots.get(key);
    if (known) return known;
    const slot: Slot = { canon: name, folder, evidence: new Map() };
    slots.set(key, slot);
    const named = byName.get(name) ?? [];
    named.push(slot);
    byName.set(name, named);
    return slot;
  };
  const factsOf = (slot: Slot): EntryFacts => facts.get(slot) ?? NO_FACTS;
  return {
    make,
    factsOf,
    find: (name, folder) =>
      (byName.get(name) ?? []).filter((slot) => isRelated(slot.folder, folder)),
    add: addEvidence,
    learn: (slot, more) => {
      facts.set(slot, { ...factsOf(slot), ...more });
    },
    has: (name) => byName.has(name),
    all: () => [...slots.values()],
  };
};
