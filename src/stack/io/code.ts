// The pass over the source files, one at a time.
import type { Unread } from '../findings';
import { folderOf } from '../folders';
import type { Declaring, EnvKey, Wanted } from '../sources/declared';
import { bundlerLine, importLines, wordsOf } from '../sources/search';
import { hasUnusedKey, indexKeys, newSeen, noteUses, type Keys, type Seen } from '../sources/seen';
import type { Ecosystem } from '../table';
import { capLines, LONG_LINES } from '../text';
import type { SourceFile } from './config-files';
import { readFileText } from './read-file';

export type Code = {
  readonly declaring: readonly Declaring[];
  readonly keys: readonly EnvKey[];
  readonly sources: readonly SourceFile[];
  readonly bigSources: readonly { readonly rel: string; readonly ecosystem: Ecosystem }[];
};

export type Read = { readonly seen: Seen; readonly unread: Unread[]; readonly filesRead: number };

type Owners = (ecosystem: Ecosystem, path: string) => readonly Declaring[];

// The manifests of the same language in the nearest folder above a file.
const ownersOf = (declaring: readonly Declaring[]): Owners => {
  const at = new Map<string, Declaring[]>();
  for (const each of declaring) {
    const { ecosystem, folder } = each.manifest;
    const key = `${ecosystem}\0${folder}`;
    const found = at.get(key) ?? [];
    found.push(each);
    at.set(key, found);
  }
  return (ecosystem, path) => {
    const parts = folderOf(path).split('/');
    const nearest = parts
      .map((_, depth) => parts.slice(0, parts.length - depth).join('/'))
      .find((folder) => at.has(`${ecosystem}\0${folder}`));
    return at.get(`${ecosystem}\0${nearest ?? '.'}`) ?? [];
  };
};

type Looking = {
  readonly source: SourceFile;
  readonly owners: readonly Declaring[];
  readonly wanted: readonly Wanted[];
  readonly isRails: boolean;
};

const lookingAt = (source: SourceFile, owners: Owners, seen: Seen): Looking => {
  const own = owners(source.ecosystem, source.rel);
  const wanted = own.flatMap((each) => each.wanted).filter((each) => !seen.imports.has(each));
  const isRails =
    source.ecosystem === 'gem' &&
    /(?:^|\/)config\/application\.rb$/.test(source.rel) &&
    own.some((each) => !seen.bundled.has(each));
  return { source, owners: own, wanted, isRails };
};

const noteBundler = (seen: Seen, { source, owners }: Looking, lines: readonly string[]): void => {
  const line = bundlerLine(lines);
  if (!line) return;
  for (const each of owners) {
    if (!seen.bundled.has(each)) seen.bundled.set(each, { file: source.rel, line });
  }
};

type Pass = { readonly seen: Seen; readonly keys: Keys; readonly unread: Unread[] };

const search = ({ seen, keys }: Pass, looking: Looking, lines: readonly string[]): void => {
  const { rel, ecosystem } = looking.source;
  for (const [wanted, line] of importLines(lines, looking.wanted, ecosystem)) {
    seen.imports.set(wanted, { file: rel, line });
  }
  for (const [index, text] of lines.entries()) {
    noteUses(seen, keys, { file: rel, line: index + 1, words: wordsOf(text) });
  }
  if (looking.isRails) noteBundler(seen, looking, lines);
};

// Answers whether the file was read.
const readOne = (pass: Pass, looking: Looking): boolean => {
  const { rel, abs } = looking.source;
  const got = readFileText(abs);
  if (!got.ok) {
    pass.unread.push({ file: rel, reason: got.reason });
    for (const each of looking.owners) pass.seen.unchecked.add(each);
    return false;
  }
  const { lines, isLong } = capLines(got.text.split('\n'));
  if (isLong) pass.unread.push({ file: rel, reason: LONG_LINES });
  search(pass, looking, lines);
  return true;
};

const isNeeded = ({ keys }: Pass, { source, wanted, isRails }: Looking): boolean =>
  wanted.length > 0 || isRails || hasUnusedKey(keys, source.rel);

export const readCode = ({ declaring, keys, sources, bigSources }: Code): Read => {
  const owners = ownersOf(declaring);
  const pass: Pass = { seen: newSeen(), keys: indexKeys(keys), unread: [] };
  const read: string[] = [];
  for (const big of bigSources) {
    for (const each of owners(big.ecosystem, big.rel)) pass.seen.unchecked.add(each);
  }
  for (const source of sources) {
    const looking = lookingAt(source, owners, pass.seen);
    if (isNeeded(pass, looking) && readOne(pass, looking)) read.push(source.rel);
  }
  return { seen: pass.seen, unread: pass.unread, filesRead: read.length };
};
