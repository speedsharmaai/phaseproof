// The requirements files that a requirements file includes, and what those include.
import { lstatSync } from 'node:fs';
import { join, posix } from 'node:path';
import { readOrDefault } from '../../kernel';
import type { Unread } from '../findings';
import { folderOf } from '../folders';
import { isDevRequirements, isEnvFile, MAX_BYTES } from '../names';
import type { Dependency } from '../readers/read';
import { readRequirements, type Include } from '../readers/requirements';
import { unreadLines } from '../sources/manifest';
import { capText, LONG_LINES } from '../text';
import { readFileText } from './read-file';

const MAX_INCLUDES = 50;
const MAX_DEPTH = 5;

export type Followed = {
  readonly deps: readonly Dependency[];
  readonly unread: readonly Unread[];
  readonly inputs: readonly string[];
};

const nothing = (unread: readonly Unread[] = []): Followed => ({ deps: [], unread, inputs: [] });

const joined = (parts: readonly Followed[]): Followed => ({
  deps: parts.flatMap((part) => part.deps),
  unread: parts.flatMap((part) => part.unread),
  inputs: parts.flatMap((part) => part.inputs),
});

// A file of the project that is small enough, with no link on the way to it.
const isPlainFile = (root: string, rel: string): boolean => {
  const end = rel.split('/').reduce((at: string | null, part) => {
    if (at === null) return null;
    const next = join(at, part);
    return readOrDefault(() => !lstatSync(next).isSymbolicLink(), false) ? next : null;
  }, root);
  const isSmall = (file: string): boolean => {
    const found = lstatSync(file);
    return found.isFile() && found.size <= MAX_BYTES;
  };
  return end !== null && readOrDefault(() => isSmall(end), false);
};

// Why an include is not followed, `''` when that needs no note, and null when it is followed.
type Refusal = string | null;

type Target = Include & { readonly rel: string };

const isOutside = ({ path, rel }: Target): boolean =>
  /^(?:\/|[A-Za-z]:)/.test(path) || rel === '..' || rel.startsWith('../');

type Chain = { readonly root: string; readonly seen: ReadonlySet<string>; readonly depth: number };

const refusal = ({ root, seen, depth }: Chain, target: Target): Refusal => {
  const { rel, constraint } = target;
  if (isEnvFile(posix.basename(rel))) return 'include points at an env file, not read';
  if (constraint) return '';
  if (isOutside(target)) return 'an included file outside the project';
  if (depth > MAX_DEPTH) return 'includes nested more than 5 deep';
  if (seen.has(rel) || isDevRequirements(`requirements-${posix.basename(rel)}`)) return '';
  return isPlainFile(root, rel)
    ? null
    : 'an included file that is missing, is a link, or is too large';
};

// `first` is the file the chain starts from, so that it is not read again.
export const followIncludes = (
  root: string,
  first: string,
  includes: readonly Include[],
): Followed => {
  const seen = new Set([first]);
  const open = (rel: string, depth: number): Followed => {
    seen.add(rel);
    const got = readFileText(join(root, ...rel.split('/')));
    if (!got.ok) return nothing([{ file: rel, reason: got.reason }]);
    const { text, isLong } = capText(got.text);
    const { value, problems } = readRequirements(text);
    const own = {
      deps: value.deps.map((dep) => ({ ...dep, file: rel })),
      unread: [
        ...(isLong ? [{ file: rel, reason: LONG_LINES }] : []),
        ...unreadLines(rel, problems),
      ],
      inputs: [rel],
    };
    return joined([own, follow(rel, value.includes, depth + 1)]);
  };
  const one = (from: string, include: Include, depth: number): Followed => {
    const rel = posix.normalize(posix.join(folderOf(from), include.path));
    const why = refusal({ root, seen, depth }, { ...include, rel });
    if (why === null) return open(rel, depth);
    return nothing(why ? [{ file: from, reason: `line ${include.line}: ${why}` }] : []);
  };
  // No deeper than the limit on nesting.
  const follow = (from: string, list: readonly Include[], depth: number): Followed => {
    const taken = list.slice(0, MAX_INCLUDES);
    const reason = `more than ${MAX_INCLUDES} includes, the rest not followed`;
    const note = list.length > MAX_INCLUDES ? [{ file: from, reason }] : [];
    return joined([nothing(note), ...taken.map((include) => one(from, include, depth))]);
  };
  return follow(first, includes, 1);
};
