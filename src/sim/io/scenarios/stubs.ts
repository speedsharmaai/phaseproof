import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { redact } from '../../scenarios/redact';
import type { Stub } from '../../scenarios/stubs';

export const writeStubs = (
  dir: string,
  stubs: readonly Stub[],
  names: readonly string[] = [],
): number => {
  const target = join(dir, 'mappings');
  mkdirSync(target, { recursive: true });
  for (const stub of stubs) {
    const text = JSON.stringify(redact(stub.mapping, names));
    writeFileSync(join(target, stub.file), `${text}\n`);
  }
  return stubs.length;
};
