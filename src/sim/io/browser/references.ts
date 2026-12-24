// The reference screenshots of an earlier run, checked against the hashes in its record before
// they go anywhere. A reference made in the other mode is refused.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { attempt } from '../../../kernel';
import { BrowserFail } from '../../browser/spec';
import { propertyOf } from '../../scenarios/property';
import { hashFile } from './files';

export type References = { readonly record: unknown; readonly dir: string };

export type Wanted = { readonly mode: string; readonly scenario: string; readonly step: string };

const isIterable = (value: unknown): value is Iterable<unknown> =>
  typeof value === 'string' ||
  (typeof value === 'object' && value !== null && Symbol.iterator in value);

const evidenceOf = (record: unknown): readonly unknown[] => {
  const list = propertyOf(record, 'evidence') ?? [];
  if (!isIterable(list)) throw new TypeError('the record of the earlier run lists no evidence');
  return [...list];
};

const isWanted = (entry: unknown, { scenario, step }: Wanted): boolean => {
  if (entry === null || entry === undefined) {
    throw new TypeError('the record of the earlier run holds an empty entry');
  }
  return (
    propertyOf(entry, 'kind') === 'screenshot' &&
    propertyOf(entry, 'scenario') === scenario &&
    propertyOf(entry, 'step') === step
  );
};

const copyOne = (
  entry: unknown,
  { dir, into }: { readonly dir: string; readonly into: string },
  scenario: string,
): void => {
  const file = propertyOf(entry, 'file');
  if (typeof file !== 'string') throw new TypeError('a screenshot in the record names no file');
  const from = join(dir, 'evidence', file);
  const name = String(propertyOf(entry, 'name'));
  const hashed = attempt(() => hashFile(from));
  if (!hashed.ok || hashed.value !== propertyOf(entry, 'sha256')) {
    throw new BrowserFail(
      'references',
      `the reference screenshot ${name} of ${scenario} is missing or no longer matches the ` +
        'hash in its record, so it was changed after that run. Run it again',
    );
  }
  copyFileSync(from, join(into, `${name}.png`));
};

const refuseOtherMode = (record: unknown, mode: string): void => {
  const made = propertyOf(propertyOf(record, 'browser'), 'mode');
  if (made === mode) return;
  throw new BrowserFail(
    'references',
    `the reference screenshots were made in ${String(made ?? 'another')} mode and this run is ` +
      `${mode}: they are never compared with each other`,
  );
};

// How many references were copied for this step.
export const referencesFor = (
  references: References | null | undefined,
  wanted: Wanted,
  into: string,
): number => {
  if (!references) return 0;
  const { record, dir } = references;
  refuseOtherMode(record, wanted.mode);
  mkdirSync(into, { recursive: true });
  const entries = evidenceOf(record);
  // One by one, so an entry that cannot be read stops the copy where it stands.
  for (const entry of entries) {
    if (isWanted(entry, wanted)) copyOne(entry, { dir, into }, wanted.scenario);
  }
  return entries.filter((entry) => isWanted(entry, wanted)).length;
};
