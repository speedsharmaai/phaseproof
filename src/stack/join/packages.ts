// A dependency whose import was found makes an entry. The others are only listed.
import { isWithin } from '../folders';
import type { Declaring, Wanted } from '../sources/declared';
import { foundImport, type Found, type Seen } from '../sources/seen';
import { HTTP, KIND, serviceNamed } from '../table';
import { raise, RANK } from './attach';
import type { Evidence, Unused } from './entry';
import type { Registry } from './registry';

export type Unimported = Unused & { readonly key: string };

export type Packages = {
  // Installed with no import line, and those where that could not be checked.
  readonly unused: Unimported[];
  readonly notChecked: Unimported[];
};

type Declared = { readonly declaring: Declaring; readonly wanted: Wanted };

const listed = ({ declaring, wanted }: Declared, kind: string): Unimported => {
  const { folder, file } = declaring.manifest;
  const { dep, key } = wanted;
  return {
    package: dep.pkg,
    key,
    kind,
    folder,
    name: key,
    file: dep.file ?? file,
    line: dep.line,
  };
};

const declaredAt = ({ declaring, wanted }: Declared): Evidence => {
  const { folder, file } = declaring.manifest;
  const { dep } = wanted;
  const isElsewhere = dep.file !== undefined && !isWithin(folder, dep.file);
  return {
    type: 'package',
    file: dep.file ?? file,
    line: dep.line,
    note: dep.pkg,
    ...(isElsewhere ? { root: file } : {}),
  };
};

const imported = ({ file, line, note }: Found): Evidence => ({
  type: 'import',
  file,
  line,
  ...(note ? { note } : {}),
});

const addImported = (registry: Registry, declared: Declared, found: Found): void => {
  const { declaring, wanted } = declared;
  const service = serviceNamed(wanted.key);
  const slot = registry.make(wanted.key, declaring.manifest.folder);
  raise(registry, slot, { kind: service?.kind, rank: RANK.known });
  registry.add(slot, declaredAt(declared));
  registry.add(slot, imported(found));
  if (service?.sdk) registry.learn(slot, { sdk: wanted.dep.pkg });
};

type Joining = {
  readonly registry: Registry;
  readonly seen: Seen;
  readonly lists: Packages;
};

// Where a dependency that makes no entry goes. One that another folder's file lists says nothing
// about this folder.
const listOf = (
  { seen, lists }: Joining,
  { declaring, wanted }: Declared,
  isFound: boolean,
): Unimported[] | null => {
  const { file } = wanted.dep;
  if (isFound || (file && !isWithin(declaring.manifest.folder, file))) return null;
  return seen.unchecked.has(declaring) ? lists.notChecked : lists.unused;
};

const take = (joining: Joining, declared: Declared): void => {
  const { declaring, wanted } = declared;
  const found = foundImport(joining.seen, declaring, wanted);
  const kind = serviceNamed(wanted.key)?.kind ?? KIND.outsideApi;
  if (found && kind !== HTTP) return addImported(joining.registry, declared, found);
  listOf(joining, declared, found !== undefined)?.push(listed(declared, kind));
};

export const joinPackages = (
  registry: Registry,
  declaring: readonly Declaring[],
  seen: Seen,
): Packages => {
  const lists: Packages = { unused: [], notChecked: [] };
  for (const each of declaring) {
    for (const wanted of each.wanted) {
      take({ registry, seen, lists }, { declaring: each, wanted });
    }
  }
  return lists;
};
