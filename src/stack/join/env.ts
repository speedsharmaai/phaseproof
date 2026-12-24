// An env key confirms an entry of the same name. One that confirms nothing is only a candidate.
import type { EnvKey } from '../sources/declared';
import type { Place, Seen } from '../sources/seen';
import { KIND, kindOf } from '../table';
import type { Candidate, Evidence } from './entry';
import type { Registry } from './registry';

export const keyEvidence = (key: EnvKey, use: Place | undefined): [Evidence, ...Evidence[]] => [
  { type: 'env', file: key.file, line: key.line, note: key.key },
  ...(use ? [{ type: 'key-use', file: use.file, line: use.line, note: key.key }] : []),
];

// Answers the keys that confirmed an entry.
export const joinKeys = (registry: Registry, keys: readonly EnvKey[], seen: Seen): Set<EnvKey> => {
  const confirmed = new Set<EnvKey>();
  for (const key of keys) {
    const [declared, ...used] = keyEvidence(key, seen.uses.get(key));
    for (const slot of registry.find(key.name, key.folder)) {
      if (!registry.add(slot, declared)) continue;
      confirmed.add(key);
      for (const each of used) registry.add(slot, each);
    }
  }
  return confirmed;
};

export const candidateOf = (key: EnvKey, use: Place | undefined): Candidate => ({
  name: key.name,
  kind: kindOf(key.name) ?? KIND.outsideApi,
  key: key.key,
  folder: key.folder,
  file: key.file,
  line: key.line,
  ...(use ? { use } : {}),
});
