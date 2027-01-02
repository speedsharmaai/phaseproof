// What differs between the base and the working tree, without writing anything.
import { hunksByPath, linesByPath, summaryOf } from '../diff';
import type { Hunk, RawRecord, Summary } from '../diff';
import { MAX_BYTES, type Content, type Rules } from '../left-out';
import { nameChange, type Change, type Edit, type Kind } from '../names';
import { UnreadableFile } from '../why';
import { contentAt, generatedFiles, gitOutput, untrackedFiles } from './files';

// Git prints a file above this size as binary, so no patch is ever longer than memory.
const DIFF = ['-c', `core.bigFileThreshold=${MAX_BYTES + 1}`, 'diff-index', '--relative'];
const AS_IT_IS = ['--no-ext-diff', '--no-textconv', '--no-color', '--ignore-submodules=dirty'];

const KINDS: Readonly<Partial<Record<string, Kind>>> = {
  A: 'new',
  D: 'deleted',
  R: 'moved',
};

export type ChangedFile = {
  readonly kind: Kind;
  readonly path: string;
  readonly from: string | null;
};

type Query = { readonly base: string; readonly renames: boolean };

const diffOf = (root: string, { base, renames }: Query, output: readonly string[]): string => {
  const found = renames ? '--find-renames' : '--no-renames';
  return gitOutput(root, [...DIFF, ...AS_IT_IS, found, ...output, base, '--']);
};

// `--stdin-paths` reads from the top of the repository, and unquotes a line that starts with `"`.
const quoted = (path: string): string =>
  `"${path.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n')}"\n`;

// A file that was only touched has no line counts, and one that is binary has none to give, so
// for those the content itself is asked.
const untouched = (root: string, { records, counts }: Summary): ReadonlySet<string> => {
  const suspects = records.filter(
    ({ isSameFile, path }) => isSameFile && (counts.get(path)?.isBinary ?? true),
  );
  if (suspects.length === 0) return new Set();
  const prefix = gitOutput(root, ['rev-parse', '--show-prefix']).replace(/\n$/, '');
  const input = suspects.map(({ path }) => quoted(`${prefix}${path}`)).join('');
  const ids = gitOutput(root, ['hash-object', '--stdin-paths'], { input }).split('\n');
  return new Set(suspects.filter(({ oldId }, at) => ids[at] === oldId).map(({ path }) => path));
};

const summaryAt = (root: string, query: Query): Summary => {
  const summary = summaryOf(diffOf(root, query, ['--raw', '--numstat', '-z', '--abbrev=64']));
  const same = untouched(root, summary);
  return { ...summary, records: summary.records.filter(({ path }) => !same.has(path)) };
};

const fileOf = ({ status, path, from }: RawRecord): ChangedFile => ({
  kind: KINDS[status] ?? 'changed',
  path,
  from,
});

// The records of git, and what it does not track as new files.
const filesOf = (root: string, summary: Summary): readonly ChangedFile[] => {
  const untracked = untrackedFiles(root);
  const added = new Set(untracked);
  return [
    ...summary.records.map(fileOf).filter(({ path }) => !added.has(path)),
    ...untracked.map((path): ChangedFile => ({ kind: 'new', path, from: null })),
  ];
};

export type DiffedFile = ChangedFile & {
  // The blob it was, or null where there was no file of its own.
  readonly oldId: string | null;
  readonly isBinary: boolean;
};

export type Diff = {
  readonly files: readonly DiffedFile[];
  // By the path a file has now. A file git does not track has none.
  readonly hunks: ReadonlyMap<string, readonly Hunk[]>;
};

// `T` is a link that became a file, or the reverse: what was there is not this file.
const hadFile = (record: RawRecord | undefined): boolean =>
  record !== undefined && record.status !== 'A' && record.status !== 'T';

const patchOf = (root: string, query: Query): string => {
  const patch = ['--patch', '--unified=0', '--inter-hunk-context=0'];
  return diffOf(root, query, [...patch, '--src-prefix=b/', '--dst-prefix=b/']);
};

// The changed files with what is needed to take their changes apart.
export const readDiff = (root: string, base: string): Diff => {
  const query = { base, renames: true };
  const summary = summaryAt(root, query);
  const records = new Map(summary.records.map((record) => [record.path, record]));
  const files = filesOf(root, summary).map((file): DiffedFile => {
    const record = file.kind === 'new' ? undefined : records.get(file.path);
    const oldId = hadFile(record) ? (record?.oldId ?? null) : null;
    return { ...file, oldId, isBinary: summary.counts.get(file.path)?.isBinary === true };
  });
  return { files, hunks: hunksByPath(patchOf(root, query)) };
};

// With renames off, a moved file counts with both its paths.
export const readChangedFiles = (root: string, base: string): readonly ChangedFile[] =>
  filesOf(root, summaryAt(root, { base, renames: false }));

// A changed file that cannot be read would give no names, and the files that use them would go
// unasked about.
const changedContent = (root: string, path: string): Content | null => {
  const content = contentAt(root, path);
  if (content === null) return null;
  const read = (): string => {
    const text = content.read();
    if (text === null) throw new UnreadableFile(path);
    return text;
  };
  return { size: content.size, read };
};

export const readChanges = (
  root: string,
  base: string,
  docPaths: readonly string[],
): readonly Change[] => {
  const query = { base, renames: true };
  const summary = summaryAt(root, query);
  const files = filesOf(root, summary);
  const lines = linesByPath(patchOf(root, query));
  const paths = files.flatMap(({ path, from }) => (from === null ? [path] : [path, from]));
  const generated = generatedFiles(root, paths);
  const rules: Rules = { docPaths, isGenerated: (path) => generated.has(path) };
  return files.map((file) => {
    const edit: Edit = {
      ...file,
      isBinary: summary.counts.get(file.path)?.isBinary === true,
      added: lines.get(file.path)?.added ?? [],
      removed: lines.get(file.path)?.removed ?? [],
    };
    return nameChange(edit, changedContent(root, file.path), rules);
  });
};
