// Scans a project: its configuration files first, then the code, then both are put together.
import type { ConfigFinding, Holding, Unread } from '../findings';
import { join } from '../join/join';
import { tidy } from '../join/tidy';
import { appNames, declaring, envKeys } from '../sources/declared';
import { MAP_NOTE, type StackMap } from '../stack-map';
import { readCode } from './code';
import { sortFile, type Sorted } from './config-files';
import { walk, type Walked } from './walk';

const oversized = ({ big, bigSources, unreadable }: Walked): Unread[] => [
  ...big.map((file) => ({ file, reason: 'it is larger than 1 MB, so it was not read' })),
  ...bigSources.map(({ rel }) => ({
    file: rel,
    reason: 'it is larger than 1 MB, so it was not checked for imports',
  })),
  ...unreadable.map((file) => ({ file, reason: 'the folder could not be opened' })),
];

const holdingsOf = (configs: readonly ConfigFinding[]) => {
  const all = configs.flatMap(({ holding }) => holding ?? []);
  const of = <K extends Holding['kind']>(kind: K) =>
    all.filter((each): each is Extract<Holding, { kind: K }> => each.kind === kind);
  const workloads = of('workloads').map((each) => each.workloads);
  return {
    manifests: of('manifest').map((each) => each.manifest),
    composes: of('compose').map((each) => each.compose),
    kubes: workloads.filter((each) => each.type === 'kubernetes'),
    helms: workloads.filter((each) => each.type === 'helm'),
    specs: of('specs').flatMap((each) => each.specs),
    envs: of('env').map((each) => each.env),
  };
};

const sortedInto = (sorted: readonly Sorted[]) => ({
  configs: sorted.flatMap((each) => (each.kind === 'config' ? [each.finding] : [])),
  sources: sorted.flatMap((each) => (each.kind === 'source' ? [each.source] : [])),
  unrecognised: sorted.flatMap((each) => (each.kind === 'unrecognised' ? [each.file] : [])),
});

export type Survey = { readonly stack: StackMap; readonly filesRead: number };

export const surveyStack = (root: string): Survey => {
  const walked = walk(root);
  const sorted = sortedInto(walked.files.flatMap((file) => sortFile(root, file)));
  const { manifests, envs, ...held } = holdingsOf(sorted.configs);
  const names = appNames(manifests);
  const wanted = { declaring: declaring(manifests), keys: envKeys(envs, names) };
  const { sources, unrecognised } = sorted;
  const code = readCode({ ...wanted, sources, bigSources: walked.bigSources });
  const joined = join({ ...wanted, ...held, appNames: names, seen: code.seen });
  const unread = [
    ...oversized(walked),
    ...sorted.configs.flatMap((config) => config.unread),
    ...code.unread,
  ];
  const stack: StackMap = {
    version: 1,
    note: MAP_NOTE,
    entries: joined.entries,
    candidates: joined.candidates,
    unused: joined.unused,
    notChecked: joined.notChecked,
    built: joined.built,
    specs: joined.specs,
    unread: tidy(unread),
    links: walked.links,
    skipped: [...walked.skipped].sort(),
    unrecognised,
    inputs: [...new Set(sorted.configs.flatMap((config) => config.inputs))].sort(),
  };
  return { stack, filesRead: code.filesRead };
};

export const scanStack = (root: string): StackMap => surveyStack(root).stack;
