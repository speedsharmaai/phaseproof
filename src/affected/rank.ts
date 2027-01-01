// The files that use the names, those with the rarest first.
const MAX_USERS = 30;
const SHOWN_NAMES = 5;

const divisorOf = (first: number, second: number): number =>
  second === 0 ? first : divisorOf(second, first % second);

// Every count up to the limit divides it, so scores are whole numbers and equal ones tie exactly.
const UNIT = Array.from({ length: MAX_USERS }, (_, at) => at + 1).reduce(
  (multiple, count) => (multiple / divisorOf(multiple, count)) * count,
  1,
);

// A file and the first line of each word in it.
export type Scan = { readonly path: string; readonly lines: ReadonlyMap<string, number> };

export type Entry = {
  readonly path: string;
  readonly line: number;
  readonly names: readonly string[];
};

type Used = { readonly name: string; readonly line: number; readonly users: number };

const byCodeUnit = (first: string, second: string): number =>
  first < second ? -1 : Number(first > second);

const usersOf = (
  scans: readonly Scan[],
  names: ReadonlySet<string>,
): ReadonlyMap<string, number> => {
  const users = new Map<string, number>();
  for (const { lines } of scans) {
    for (const name of lines.keys()) {
      if (names.has(name)) users.set(name, (users.get(name) ?? 0) + 1);
    }
  }
  return users;
};

// The names that count for nothing because too many files use them, the least used first.
export const commonNames = (
  scans: readonly Scan[],
  names: ReadonlySet<string>,
): readonly string[] =>
  [...usersOf(scans, names)]
    .filter(([, users]) => users > MAX_USERS)
    .sort(([first, few], [second, many]) => few - many || byCodeUnit(first, second))
    .map(([name]) => name);

const scored = (
  { path, lines }: Scan,
  users: ReadonlyMap<string, number>,
): (Entry & { readonly score: number }) | null => {
  const used = [...lines].flatMap(([name, line]): readonly Used[] => {
    const count = users.get(name);
    return count === undefined || count > MAX_USERS ? [] : [{ name, line, users: count }];
  });
  if (used.length === 0) return null;
  used.sort((first, second) => first.users - second.users || byCodeUnit(first.name, second.name));
  return {
    path,
    line: used.reduce((least, { line }) => Math.min(least, line), Infinity),
    names: used.slice(0, SHOWN_NAMES).map(({ name }) => name),
    score: used.reduce((sum, each) => sum + UNIT / each.users, 0),
  };
};

// `scans` are the unchanged files, all of them: a name's worth depends on how many use it.
export const rank = (scans: readonly Scan[], names: ReadonlySet<string>): readonly Entry[] => {
  const users = usersOf(scans, names);
  return scans
    .flatMap((scan) => scored(scan, users) ?? [])
    .sort((first, second) => second.score - first.score || byCodeUnit(first.path, second.path))
    .map(({ path, line, names: shown }) => ({ path, line, names: shown }));
};
