// What the source files have shown so far. The pass reads one file at a time and only as long as
// something is still wanted from it, so what is found decides what is read next.
import { foldersOver, isWithin } from '../folders';
import type { Declaring, EnvKey, Wanted } from './declared';

export type Place = { readonly file: string; readonly line: number };
export type Found = Place & { readonly note?: string };

export type Seen = {
  readonly imports: Map<Wanted, Found>;
  readonly uses: Map<EnvKey, Place>;
  // Manifests whose code could not all be read.
  readonly unchecked: Set<Declaring>;
  // Where a Rails application loads every gem of its Gemfile.
  readonly bundled: Map<Declaring, Place>;
};

export type Keys = {
  readonly byKey: ReadonlyMap<string, readonly EnvKey[]>;
  // Keys that no file has named yet, by the folder of their env file.
  readonly unused: Map<string, Set<EnvKey>>;
};

export const newSeen = (): Seen => ({
  imports: new Map(),
  uses: new Map(),
  unchecked: new Set(),
  bundled: new Map(),
});

export const indexKeys = (keys: readonly EnvKey[]): Keys => {
  const byKey = new Map<string, EnvKey[]>();
  const unused = new Map<string, Set<EnvKey>>();
  for (const each of keys) {
    const named = byKey.get(each.key) ?? [];
    named.push(each);
    byKey.set(each.key, named);
    const folder = unused.get(each.folder) ?? new Set();
    folder.add(each);
    unused.set(each.folder, folder);
  }
  return { byKey, unused };
};

export const hasUnusedKey = ({ unused }: Keys, path: string): boolean =>
  foldersOver(path).some((folder) => Boolean(unused.get(folder)?.size));

export const noteUses = (
  seen: Seen,
  keys: Keys,
  at: Place & { words: readonly string[] },
): void => {
  const { file, line } = at;
  for (const word of at.words) {
    for (const key of keys.byKey.get(word) ?? []) {
      if (seen.uses.has(key) || !isWithin(key.folder, file)) continue;
      seen.uses.set(key, { file, line });
      keys.unused.get(key.folder)?.delete(key);
    }
  }
};

// The import line of a dependency: its own, or the line by which Bundler loads it.
export const foundImport = (
  seen: Seen,
  declaring: Declaring,
  wanted: Wanted,
): Found | undefined => {
  const own = seen.imports.get(wanted);
  if (own) return own;
  const bundled = seen.bundled.get(declaring);
  if (!bundled || wanted.dep.noRequire) return undefined;
  return { ...bundled, note: 'Bundler.require' };
};
