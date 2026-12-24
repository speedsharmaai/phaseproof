// The map as the `stack` command prints it.
import type { Unread } from './findings';
import type { Entry, Unused } from './join/entry';
import type { StackMap } from './stack-map';
import { KIND_ORDER } from './table';

const MAX_ROWS = 40;
const MAX_SHOWN_EVIDENCE = 12;

const where = ({ evidence }: Entry): string => {
  const shown = evidence
    .slice(0, MAX_SHOWN_EVIDENCE)
    .map((each) => `${each.file}:${each.line}`)
    .join('  ');
  const more = evidence.length - MAX_SHOWN_EVIDENCE;
  return more > 0 ? `${shown}  and ${more} more` : shown;
};

const rows = <T>(list: readonly T[], format: (row: T) => string): string[] => {
  const shown = list.slice(0, MAX_ROWS).map((row) => format(row));
  const more = list.length - MAX_ROWS;
  if (more <= 0) return shown;
  return [...shown, `  and ${more} more (all of them are in .phaseproof/stack.json)`];
};

const headed = <T>(heading: string, list: readonly T[], format: (row: T) => string): string[] =>
  list.length ? [heading, ...rows(list, format)] : [];

const entriesOfKind = (all: readonly Entry[], kind: string): string[] => {
  const list = all.filter((entry) => entry.kind === kind);
  const width = Math.max(0, ...list.slice(0, MAX_ROWS).map((entry) => entry.name.length));
  return headed(kind, list, (entry) => {
    const strength = entry.strength === 'strong' ? 'agreed' : 'one source only';
    return `  ${entry.name.padEnd(width)}  ${entry.folder}  ${strength}  ${where(entry)}`;
  });
};

const packageRow = ({ package: name, kind, name: key, folder, file, line }: Unused & Named) =>
  `  ${name}  ${kind}: ${key}  ${folder}  ${file}:${line}`;

type Named = { readonly name: string };

const problem = (unread: Unread): string =>
  'more' in unread && unread.more
    ? `and ${unread.more} more problems in ${unread.file}`
    : `could not read ${unread.file}: ${'reason' in unread ? unread.reason : undefined}`;

const listsOf = (map: StackMap): string[] => [
  ...headed(
    'possible, from env key names only (not dependencies until something else agrees)',
    map.candidates,
    (each) => `  ${each.name}  ${each.folder}  ${each.file}:${each.line}`,
  ),
  ...headed('installed, not used (no import line found)', map.unused, packageRow),
  ...headed(
    'not checked (a source file that could import them was too large or could not be read)',
    map.notChecked,
    packageRow,
  ),
  ...headed(
    "specs that match no dependency (they may describe this project's own API)",
    map.specs,
    (each) => `  ${each.file}  ${each.title}`,
  ),
];

export const formatStack = (map: StackMap): string => {
  const entries = KIND_ORDER.flatMap((kind) => entriesOfKind(map.entries, kind));
  return [
    ...entries,
    ...(map.entries.length ? [] : ['no dependencies found']),
    ...listsOf(map),
    ...rows(map.unread, problem),
    ...rows(map.unrecognised, (file) => `manifest not recognised: ${file}`),
    ...rows(map.links, (file) => `skipped a link: ${file}`),
    ...(map.skipped.length ? [`folders skipped by name: ${map.skipped.join(', ')}`] : []),
  ].join('\n');
};
