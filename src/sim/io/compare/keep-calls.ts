// After a scenario: what each mock answered, kept under the run's cache and hashed into its
// record.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, parseJson, sha256 } from '../../../kernel';
import { keptCall, type Kept } from '../../compare/calls';
import { renderedArgs } from '../../environment/compose';
import type { Manifest, MockEntry } from '../../environment/manifest-types';
import { propertyOf } from '../../scenarios/property';
import { scrub } from '../../scenarios/scrub';
import type { Machine } from '../environment/machine';
import { projectName } from '../environment/project';

export type Keeping = {
  readonly machine: Machine;
  readonly manifest: Manifest;
  readonly file: string;
  readonly dir: string;
  readonly secrets: readonly string[];
};

export type KeptCalls = { readonly hash: string; readonly n: number } | { readonly error: string };

// A call that cannot be run stops the run. An answer that is not a journal is said in the record.
const answerOf = (keeping: Keeping, mock: MockEntry): string => {
  const { machine, file } = keeping;
  const compose = { root: machine.root, project: projectName(machine.root) };
  const url = `http://localhost:${mock.port}/__admin/requests`;
  const args = ['exec', '-T', mock.service, 'curl', '-s', url];
  return machine.docker.sync(renderedArgs(compose, file, args)).stdout;
};

const requestsOf = (answer: string): { readonly list: unknown } | null => {
  const read = attempt(() => {
    const journal = parseJson(answer);
    if (journal === null) throw new TypeError('the journal is not an object');
    return { list: propertyOf(journal, 'requests') ?? [] };
  });
  return read.ok ? read.value : null;
};

const inOrder = (list: unknown): readonly Kept[] => {
  if (!Array.isArray(list)) throw new TypeError('the journal lists no requests');
  return list
    .map(keptCall)
    .toSorted((a, b) => Number(a['at']) - Number(b['at']))
    .map((call) => Object.fromEntries(Object.entries(call).filter(([key]) => key !== 'at')));
};

type Place = { readonly scenario: string; readonly api: string };

const keepOne = (keeping: Keeping, mock: MockEntry, { scenario, api }: Place): KeptCalls => {
  const journal = requestsOf(answerOf(keeping, mock));
  if (!journal) return { error: 'the mock did not return its request journal' };
  const calls = inOrder(journal.list);
  const text = `${JSON.stringify(scrub(calls, keeping.secrets))}\n`;
  mkdirSync(join(keeping.dir, scenario), { recursive: true });
  writeFileSync(join(keeping.dir, scenario, `calls-${api}.json`), text);
  return { hash: sha256(text), n: calls.length };
};

export const keepCalls = (
  keeping: Keeping,
  scenario: string,
): Readonly<Record<string, KeptCalls>> =>
  Object.fromEntries(
    Object.entries(keeping.manifest.mocks ?? {}).map(([api, mock]) => [
      api,
      keepOne(keeping, mock, { scenario, api }),
    ]),
  );
