// What `affected` says in a phase whose scope has **Touches:** or **Used by:**.
import { notCompared, type Dependents, type Listed } from '../affected';
import type { Outsider, Uncompared } from '../affected';
import { printable } from '../kernel';
import { commonWords, entryLine, LEADS, moreWords, nothingChanged } from './affected-words';
import { sinceWords, startWords } from './affected-words';
import type { Asked, Since } from './affected-words';

const useOf = ({ line, names, isGone }: Listed): string => {
  if (isGone) return '  no longer there';
  return line === null ? '' : `:${line}  ${names.join(', ')}`;
};

const listedLine = (entry: Listed): string =>
  `- [${entry.id}] ${printable(entry.path)}${useOf(entry)}`;

const outsideLine = ({ id, path, kind }: Outsider): string =>
  `- [${id}] ${printable(path)}  ${kind}`;

const group = (title: string, lines: readonly string[]): readonly string[] =>
  lines.length ? [title, ...lines] : [];

const restLines = ({ more }: Dependents, all: boolean): readonly string[] => {
  if (!all) return more.length ? [moreWords(more.length)] : [];
  return more.map(entryLine);
};

const groupLines = (dependents: Dependents, since: string, all: boolean): readonly string[] => {
  const { named, found, outside } = dependents;
  return [
    ...group('Files that **Used by:** names:', named.map(listedLine)),
    ...group(`Other files you did not change that use names from what changed since ${since}:`, [
      ...found.map(listedLine),
      ...restLines(dependents, all),
    ]),
    ...group(`Files changed outside **Touches:** since ${since}:`, outside.map(outsideLine)),
    ...(found.length ? [LEADS] : []),
  ];
};

type Compared = {
  readonly state: 'compared';
  readonly since: Since;
  readonly changed: number;
  readonly isBelowTop: boolean;
  readonly common: readonly string[];
  readonly dependents: Dependents;
};

type NamedOnly = {
  readonly state: 'named';
  readonly why: Uncompared;
  readonly dependents: Dependents;
};

export type PhaseListing = {
  readonly phased: Compared | NamedOnly;
  readonly asked: Asked;
  readonly startsAt: string | null;
};

const namedReport = ({ why, dependents }: NamedOnly): string => {
  const first = `The changed files were not compared, because ${notCompared(why)}.`;
  const lines = groupLines(dependents, '', false);
  return [first, ...(lines.length ? lines : ['**Used by:** names no file to check.'])].join('\n');
};

const comparedReport = (compared: Compared, asked: Asked): string => {
  const { since, changed, isBelowTop, common, dependents } = compared;
  const words = sinceWords(since, asked.base);
  const lines = groupLines(dependents, words, asked.all);
  const nothing = changed === 0 ? [`${nothingChanged(isBelowTop, words)}.`] : [];
  const unlisted = dependents.found.length ? [] : commonWords(common);
  if (lines.length) return [...nothing, ...lines, ...unlisted].join('\n');
  const where = isBelowTop ? ' in this project' : '';
  return [...nothing, `No file to check${where} since ${words}.`, ...unlisted].join('\n');
};

export const dependentsReport = ({ phased, asked, startsAt }: PhaseListing): string => {
  const report = phased.state === 'compared' ? comparedReport(phased, asked) : namedReport(phased);
  return [...startWords(startsAt), report].join('\n');
};
