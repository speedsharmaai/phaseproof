// What `affected` says in a phase whose scope has **Touches:** or **Used by:**.
import type { Dependents, Listed, Outsider } from '../affected';
import { printable } from '../kernel';
import { LEADS, moreWords, sinceWords, startWords } from './affected-words';
import type { Asked, Since } from './affected-words';

const NOT_COMPARED = {
  'no-git': 'this folder is not a git repository',
  'no-commit': 'there is no commit yet',
  'approval-base': 'the commit this phase started on is not there to compare with',
} as const;

const useOf = ({ line, names }: Listed): string =>
  line === null ? '' : `:${line}  ${names.join(', ')}`;

const listedLine = (entry: Listed): string =>
  `- [${entry.id}] ${printable(entry.path)}${useOf(entry)}`;

const outsideLine = ({ id, path, kind }: Outsider): string =>
  `- [${id}] ${printable(path)}  ${kind}`;

const group = (title: string, lines: readonly string[]): readonly string[] =>
  lines.length ? [title, ...lines] : [];

const restLines = ({ more }: Dependents, all: boolean): readonly string[] => {
  if (!all) return more.length ? [moreWords(more.length)] : [];
  return more.map(({ path, line, names }) => `- ${printable(path)}:${line}  ${names.join(', ')}`);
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
  readonly dependents: Dependents;
};

// Nothing compared. A git that failed is refused before it gets here.
type NamedOnly = {
  readonly state: 'named';
  readonly why: { readonly reason: string };
  readonly dependents: Dependents;
};

export type PhaseListing = {
  readonly phased: Compared | NamedOnly;
  readonly asked: Asked;
  readonly startsAt: string | null;
};

const namedReport = (dependents: Dependents, reason: keyof typeof NOT_COMPARED): string => {
  const why = `The changed files were not compared, because ${NOT_COMPARED[reason]}.`;
  const lines = groupLines(dependents, '', false);
  return [why, ...(lines.length ? lines : ['**Used by:** names no file to check.'])].join('\n');
};

const comparedReport = ({ since, changed, dependents }: Compared, asked: Asked): string => {
  const compared = sinceWords(since, asked.base);
  const lines = groupLines(dependents, compared, asked.all);
  const nothing = changed === 0 ? [`Nothing changed since ${compared}.`] : [];
  if (lines.length) return [...nothing, ...lines].join('\n');
  return [...nothing, `No file to check since ${compared}.`].join('\n');
};

export const dependentsReport = ({ phased, asked, startsAt }: PhaseListing): string => {
  if (phased.state === 'compared') {
    return [...startWords(startsAt), comparedReport(phased, asked)].join('\n');
  }
  const { reason } = phased.why;
  const known = reason === 'no-git' || reason === 'no-commit' ? reason : 'approval-base';
  return [...startWords(startsAt), namedReport(phased.dependents, known)].join('\n');
};
