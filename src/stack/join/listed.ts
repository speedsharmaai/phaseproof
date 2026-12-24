// The entries and lists in the order and shape they are written.
import { KIND, KIND_ORDER } from '../table';
import type { Contract, Entry, EntryFacts, Evidence, Unused } from './entry';
import type { Packages, Unimported } from './packages';
import type { Registry, Slot } from './registry';

// Evidence of one group comes from one kind of file.
const GROUP: Readonly<Record<string, string>> = {
  package: 'client',
  import: 'client',
  'key-use': 'client',
  compose: 'deploy',
  kubernetes: 'deploy',
  helm: 'deploy',
  broker: 'deploy',
  env: 'env',
  spec: 'spec',
};

const contractOf = ({ contract, sdk }: EntryFacts): Contract => {
  if (contract) return contract;
  return sdk ? { source: 'sdk', package: sdk } : { source: 'calls' };
};

const extras = (facts: EntryFacts): Partial<Entry> => {
  const { kind, via, service, operations } = facts;
  return {
    ...(via ? { via } : {}),
    ...(service ? { service } : {}),
    ...(operations ? { operations } : {}),
    ...(kind === KIND.outsideApi ? { contract: contractOf(facts) } : {}),
  };
};

const entryOf = (slot: Slot, facts: EntryFacts): Entry => {
  const evidence: readonly Evidence[] = [...slot.evidence.values()];
  const groups = new Set(evidence.map((each) => GROUP[each.type]));
  return {
    kind: facts.kind,
    name: facts.display ?? slot.canon,
    folder: slot.folder,
    strength: groups.size >= 2 ? 'strong' : 'weak',
    evidence,
    ...extras(facts),
  };
};

const byKindAndName = (first: Entry, second: Entry): number =>
  KIND_ORDER.indexOf(first.kind) - KIND_ORDER.indexOf(second.kind) ||
  first.name.localeCompare(second.name) ||
  first.folder.localeCompare(second.folder);

export const listEntries = (registry: Registry): Entry[] =>
  registry
    .all()
    .map((slot) => entryOf(slot, registry.factsOf(slot)))
    .sort(byKindAndName);

export const byFileAndLine = (
  first: { readonly file: string; readonly line: number | undefined },
  second: { readonly file: string; readonly line: number | undefined },
): number => first.file.localeCompare(second.file) || (first.line ?? 0) - (second.line ?? 0);

const rowOf = ({ package: name, kind, key, folder, file, line }: Unimported): Unused => ({
  package: name,
  kind,
  name: key,
  folder,
  file,
  line,
});

// A package that was not found imported still counts for an entry of its own folder.
export const listUnused = (registry: Registry, { unused }: Packages): Unused[] =>
  unused
    .flatMap((each) => {
      const { kind, key, folder, file, line } = each;
      const found = kind === 'http' ? [] : registry.find(key, folder);
      const targets = found.filter((slot) => slot.folder === folder);
      const note = `${each.package} (no import found)`;
      for (const slot of targets) registry.add(slot, { type: 'package', file, line, note });
      return targets.length ? [] : [rowOf(each)];
    })
    .sort(byFileAndLine);

export const listNotChecked = ({ notChecked }: Packages): Unused[] => notChecked.map(rowOf);

// One step, because the order counts: a package with no import adds to the entries of its folder.
export const listFound = (
  registry: Registry,
  packages: Packages,
): { readonly entries: Entry[]; readonly unused: Unused[] } => {
  const unused = listUnused(registry, packages);
  return { entries: listEntries(registry), unused };
};
