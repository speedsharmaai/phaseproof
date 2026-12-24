// An OpenAPI description gives the operations of the outside API it names.
import { canon } from '../canon';
import type { SpecFile } from '../findings';
import { isWithin } from '../folders';
import type { Spec } from '../readers/spec';
import type { EnvKey } from '../sources/declared';
import type { Seen } from '../sources/seen';
import { attach } from './attach';
import type { Evidence, UnmatchedSpec } from './entry';
import { keyEvidence } from './env';
import type { Registry, Slot } from './registry';

export type Describing = {
  readonly registry: Registry;
  readonly seen: Seen;
  readonly keysByName: ReadonlyMap<string, readonly EnvKey[]>;
  // Grows as descriptions confirm further keys.
  readonly confirmed: Set<EnvKey>;
};

type OpenApi = Extract<Spec, { readonly type: 'openapi' }>;
type File = Pick<SpecFile, 'file' | 'folder'>;

// An env key of the same name can stand for the dependency that no manifest has.
type Named = { readonly name: string; readonly file: string; readonly evidence: Evidence };

const fromKeys = (
  { registry, seen, keysByName, confirmed }: Describing,
  { name, file, evidence }: Named,
): Slot[] => {
  const targets: Slot[] = [];
  const keys = (keysByName.get(name) ?? []).filter(
    (key) => !confirmed.has(key) && isWithin(key.folder, file),
  );
  for (const key of keys) {
    const named = keyEvidence(key, seen.uses.get(key));
    for (const slot of attach(registry, { name, folder: key.folder, evidence: named })) {
      confirmed.add(key);
      if (registry.add(slot, evidence) && !targets.includes(slot)) targets.push(slot);
    }
  }
  return targets;
};

export const joinOpenApi = (
  describing: Describing,
  at: File,
  spec: OpenApi,
): readonly UnmatchedSpec[] => {
  const { registry } = describing;
  const { file, folder } = at;
  const evidence = { type: 'spec', file, line: spec.titleLine, note: spec.title };
  const name = canon(spec.title);
  const related = registry.find(name, folder).filter((slot) => registry.add(slot, evidence));
  const isUnknown = !related.length && !registry.has(name);
  const targets = isUnknown ? fromKeys(describing, { name, file, evidence }) : related;
  for (const slot of targets) {
    registry.add(slot, evidence);
    const operations = spec.operations.map(({ op, line }) => ({ op, file, line }));
    registry.learn(slot, { operations, contract: { source: 'spec', file } });
  }
  if (targets.length) return [];
  const operations = spec.operations.map(({ op }) => op);
  return [{ file, title: spec.title, type: spec.type, operations }];
};
