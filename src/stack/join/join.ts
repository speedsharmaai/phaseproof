// Puts together what the sources found. The order of the steps matters: an env key, and then a
// description, can only confirm what a package or a deployment has made.
import type { ComposeFile, ManifestFile, SpecFile, WorkloadFile } from '../findings';
import type { Declaring, EnvKey } from '../sources/declared';
import type { Seen } from '../sources/seen';
import { joinAsyncApi } from './asyncapi';
import { joinCompose, joinWorkloads, ownerFolders, type Apps } from './deploy';
import type { Built, Candidate, Entry, UnmatchedSpec, Unused } from './entry';
import { candidateOf, joinKeys } from './env';
import { byFileAndLine, listEntries, listNotChecked, listUnused } from './listed';
import { joinOpenApi, type Describing } from './openapi';
import { joinPackages } from './packages';
import { createRegistry } from './registry';

export type Joining = {
  readonly declaring: readonly Declaring[];
  readonly keys: readonly EnvKey[];
  readonly appNames: ReadonlySet<string>;
  readonly composes: readonly ComposeFile[];
  readonly kubes: readonly WorkloadFile[];
  readonly helms: readonly WorkloadFile[];
  readonly specs: readonly SpecFile[];
  readonly seen: Seen;
};

export type Joined = {
  readonly entries: Entry[];
  readonly candidates: Candidate[];
  readonly unused: Unused[];
  readonly notChecked: Unused[];
  readonly built: Built[];
  readonly specs: UnmatchedSpec[];
};

const appsOf = ({ declaring, appNames, keys }: Joining): Apps => {
  const manifests: readonly ManifestFile[] = declaring.map((each) => each.manifest);
  return {
    names: appNames,
    folders: new Set(manifests.map((manifest) => manifest.folder)),
    ownerFolder: ownerFolders(manifests),
    envStems: new Set(keys.map((key) => key.name)),
  };
};

const byName = (keys: readonly EnvKey[]): ReadonlyMap<string, readonly EnvKey[]> => {
  const named = new Map<string, EnvKey[]>();
  for (const key of keys) {
    const same = named.get(key.name) ?? [];
    same.push(key);
    named.set(key.name, same);
  }
  return named;
};

const joinSpecs = (describing: Describing, specs: readonly SpecFile[]): UnmatchedSpec[] =>
  specs.flatMap((file) =>
    file.spec.type === 'openapi'
      ? joinOpenApi(describing, file, file.spec)
      : joinAsyncApi(describing.registry, file, file.spec),
  );

export const join = (joining: Joining): Joined => {
  const { declaring, keys, composes, kubes, helms, specs, seen } = joining;
  const registry = createRegistry();
  const packages = joinPackages(registry, declaring, seen);
  const apps = appsOf(joining);
  const built = joinCompose(registry, apps, composes);
  joinWorkloads(registry, apps, kubes);
  joinWorkloads(registry, apps, helms);
  const confirmed = joinKeys(registry, keys, seen);
  const describing = { registry, seen, keysByName: byName(keys), confirmed };
  const unmatched = joinSpecs(describing, specs);
  const candidates = keys
    .filter((key) => !confirmed.has(key))
    .map((key) => candidateOf(key, seen.uses.get(key)))
    .sort(byFileAndLine);
  // Listed first: a package with no import adds to the entries.
  const unused = listUnused(registry, packages);
  return {
    entries: listEntries(registry),
    candidates,
    unused,
    notChecked: listNotChecked(packages),
    built,
    specs: unmatched,
  };
};
