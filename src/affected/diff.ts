// What git prints about a diff, read into values.
import { plusPath } from '../gate';

export type RawRecord = {
  readonly status: string;
  readonly path: string;
  readonly from: string | null;
  // The blob it was, and whether only its content can have changed.
  readonly oldId: string;
  readonly isSameFile: boolean;
};

export type Counted = { readonly isBinary: boolean };

export type Summary = {
  readonly records: readonly RawRecord[];
  // By path, as the record has it. Git leaves out a file that was only touched.
  readonly counts: ReadonlyMap<string, Counted>;
};

const NUMSTAT = /^(\d+|-)\t(\d+|-)\t/;

const recordOf = (header: string, next: () => string): RawRecord => {
  const [oldMode = '', newMode, oldId = '', , code = ''] = header.slice(1).split(' ');
  const status = code.slice(0, 1);
  const first = next();
  const isPair = status === 'R';
  return {
    status,
    path: isPair ? next() : first,
    from: isPair ? first : null,
    oldId,
    isSameFile: status === 'M' && oldMode === newMode && oldMode.startsWith('100'),
  };
};

const countOf = (token: string, next: () => string): readonly [string, Counted] => {
  const [counted = '', added] = NUMSTAT.exec(token) ?? [];
  const inline = token.slice(counted.length);
  if (!inline) next();
  return [inline || next(), { isBinary: added === '-' }];
};

// `--raw --numstat -z`. A rename has no path in its numstat record: both names follow it.
export const summaryOf = (output: string): Summary => {
  const tokens = output.split('\0').values();
  const next = (): string => tokens.next().value ?? '';
  const records: RawRecord[] = [];
  const counts = new Map<string, Counted>();
  for (const token of tokens) {
    if (token.startsWith(':')) records.push(recordOf(token, next));
    else if (NUMSTAT.test(token)) counts.set(...countOf(token, next));
  }
  return { records, counts };
};

export type Lines = { readonly added: string[]; readonly removed: string[] };

const pathIn = (header: readonly string[]): string | null => {
  const pathAfter = (mark: string): string | null => {
    const line = header.find((each) => each.startsWith(mark));
    return line ? plusPath(line) : null;
  };
  return pathAfter('+++ ') ?? pathAfter('--- ');
};

type Section = { readonly path: string; readonly hunks: readonly string[] };

const sectionsOf = (patch: string): readonly Section[] =>
  `\n${patch}`.split('\ndiff --git ').flatMap((section): readonly Section[] => {
    const lines = section.split('\n');
    const hunk = lines.findIndex((line) => line.startsWith('@@'));
    const path = hunk < 0 ? null : pathIn(lines.slice(0, hunk));
    return path === null ? [] : [{ path, hunks: lines.slice(hunk) }];
  });

// A patch made with `--src-prefix=b/ --dst-prefix=b/`, so that both of its names read alike.
export const linesByPath = (patch: string): ReadonlyMap<string, Lines> => {
  const files = new Map<string, Lines>();
  for (const { path, hunks } of sectionsOf(patch)) {
    // A file that became a link has two sections.
    const found = files.get(path) ?? { added: [], removed: [] };
    files.set(path, found);
    for (const line of hunks) {
      if (line.startsWith('+')) found.added.push(line.slice(1));
      else if (line.startsWith('-')) found.removed.push(line.slice(1));
    }
  }
  return files;
};

// Where a block of a patch without context lines was and is. With a count of 0 the line number
// is the one the block comes after.
export type Hunk = {
  readonly oldAt: number;
  readonly oldCount: number;
  readonly at: number;
  readonly count: number;
};

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

const hunkOf = (line: string): readonly Hunk[] => {
  const found = HUNK.exec(line);
  if (!found) return [];
  const [, oldAt, oldCount = '1', at, count = '1'] = found;
  return [
    { oldAt: Number(oldAt), oldCount: Number(oldCount), at: Number(at), count: Number(count) },
  ];
};

export const hunksByPath = (patch: string): ReadonlyMap<string, readonly Hunk[]> =>
  new Map(sectionsOf(patch).map(({ path, hunks }) => [path, hunks.flatMap(hunkOf)]));

// `check-attr -z`: the path, the attribute and its value.
export const generatedIn = (output: string): ReadonlySet<string> => {
  const fields = output.split('\0');
  return new Set(
    fields.filter((_, at) => at % 3 === 0 && ['set', 'true'].includes(fields[at + 2] ?? '')),
  );
};
