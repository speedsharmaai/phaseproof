// What git prints for the questions the gate asks, read into values.
import { attempt, parseJson } from '../kernel';

export const nulList = (output: string): string[] => output.split('\0').filter(Boolean);

export type NameStatus = { readonly code: string; readonly from: string; readonly to: string };

// `--name-status -z`: a code and a path, or a code and two paths for a rename or a copy.
export const nameStatus = (output: string): NameStatus[] => {
  const records = nulList(output).values();
  const entries: NameStatus[] = [];
  for (const code of records) {
    const from: string = records.next().value ?? '';
    const isPair = code.startsWith('R') || code.startsWith('C');
    const to: string = isPair ? (records.next().value ?? '') : from;
    entries.push({ code: isPair ? code.slice(0, 1) : code, from, to });
  }
  return entries;
};

export type TreeEntry = { readonly path: string; readonly type: string; readonly oid: string };

// `ls-tree -r -z`: "mode type oid", a tab and the path.
export const treeEntries = (output: string): TreeEntry[] =>
  nulList(output).map((entry) => {
    const tab = entry.indexOf('\t');
    const [, type = '', oid = ''] = entry.slice(0, tab).split(' ');
    return { path: entry.slice(tab + 1), type, oid };
  });

// The path of a "+++ b/..." line. Git quotes a name with unusual characters.
export const plusPath = (line: string): string | null => {
  const written = line.slice(4);
  if (!written.startsWith('"')) return sideB(written.replace(/\t$/, ''));
  const unquoted = attempt(() => parseJson(written.split('\t', 1)[0] ?? ''));
  return unquoted.ok && typeof unquoted.value === 'string' ? sideB(unquoted.value) : null;
};

const sideB = (path: string): string | null => (path.startsWith('b/') ? path.slice(2) : null);

export type Numstat = { readonly path: string; readonly changedLines: number };

// `--numstat -z`: added, deleted and the path. A rename has no path there, and its old and new
// names follow as two records of their own.
export const numstat = (output: string): Numstat[] => {
  const records = output.split('\0').values();
  const entries: Numstat[] = [];
  for (const record of records) {
    if (!record) continue;
    const [added, deleted, ...rest] = record.split('\t');
    const inline = rest.join('\t');
    if (!inline) records.next();
    const path: string = inline || (records.next().value ?? '');
    entries.push({ path, changedLines: (Number(added) || 0) + (Number(deleted) || 0) });
  }
  return entries;
};

// `status --porcelain=v1 -z`: two letters, a space and the path. A rename or a copy is followed by
// the path it came from.
export const statusPaths = (output: string): string[] => {
  const records = nulList(output).values();
  const paths: string[] = [];
  for (const record of records) {
    paths.push(record.slice(3));
    if (/[RC]/.test(record.slice(0, 2))) paths.push(records.next().value ?? '');
  }
  return paths;
};
