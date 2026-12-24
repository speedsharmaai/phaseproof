import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord, readOrDefault } from '../../kernel';
import { readJson, readText, writeJson } from '../../kernel/io';
import { ppPath } from '../../phase';
import { about, covering, describe, factsIn, LEARNINGS, type Fact } from '../facts';
import { judge, type Judged } from '../rulings';

const MAX_SOURCE = 256 * 1024;

const recordFile = (root: string): string => ppPath(root, 'runs', 'facts.json');

const readSource = (root: string, path: string): string | null => {
  const file = join(root, path);
  const isSmall = readOrDefault(() => statSync(file).size <= MAX_SOURCE, false);
  return isSmall ? readText(file) : null;
};

const decisions = (root: string): readonly string[] =>
  readOrDefault(
    () =>
      readdirSync(join(root, 'docs', 'decisions'))
        .filter((name) => name.toLowerCase().endsWith('.md'))
        .sort()
        .map((name) => `docs/decisions/${name}`),
    [],
  );

export const loadFacts = (root: string): Fact[] =>
  [LEARNINGS, ...decisions(root)].flatMap((source) => {
    const text = readSource(root, source);
    return text ? factsIn(source, text) : [];
  });

export const factsFor = (root: string, path: string, facts = loadFacts(root)): Fact[] =>
  about(facts, path);

export const factsCovering = (
  root: string,
  paths: readonly string[],
  facts = loadFacts(root),
): Fact[] => covering(facts, paths);

const recorded = (root: string): unknown => readJson(recordFile(root), {});

const checkedAt = (root: string, fact: Fact): string => {
  const record = recorded(root);
  const entry = isRecord(record) ? record[fact.id] : undefined;
  const phase = isRecord(entry) ? entry['phase'] : undefined;
  return typeof phase === 'string'
    ? `checked at the phase ${phase} gate`
    : 'not checked by a gate yet';
};

export const describeFact = (root: string, fact: Fact): string =>
  describe(fact, checkedAt(root, fact));

export const judgeFacts = (
  root: string,
  paths: readonly string[],
  review: string | null | undefined,
): Judged => {
  const facts = loadFacts(root);
  return judge(facts, covering(facts, paths), review);
};

// Notes at which gate each of these facts was last found to hold.
export const confirmFacts = (root: string, phase: string, facts: readonly Fact[]): number => {
  if (!facts.length) return 0;
  const record = recorded(root) ?? {};
  // A record that is a single value cannot take an entry, and the gate stops on it.
  if (typeof record !== 'object') throw new TypeError(`${recordFile(root)} holds no record`);
  const at = new Date().toISOString();
  const entries = facts.map(({ id, source, line }) => [id, { phase, at, source, line }] as const);
  // A list is written back as it was: an entry put on it would not be saved.
  writeJson(
    recordFile(root),
    Array.isArray(record) ? record : { ...record, ...Object.fromEntries(entries) },
  );
  return facts.length;
};
