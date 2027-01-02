// The steps of a test command: which of them check more than tests do, and which of them fail in
// words that this cannot read.
export type Scripts = Readonly<Record<string, string>>;

// The scripts of the `package.json` in a folder, from where the command runs.
export type ScriptsAt = (folder: string) => Scripts;

export type Steps = {
  readonly checkers: readonly string[];
  readonly unreadable: readonly string[];
};

const CHECKERS: ReadonlySet<string> = new Set(
  (
    'eslint biome prettier oxlint oxfmt xo standard stylelint dprint jshint tslint knip publint ' +
    'tsc tsgo vue-tsc flow'
  ).split(' '),
);
const READABLE: ReadonlySet<string> = new Set(['vitest', 'jest', 'tsc', 'esbuild']);
const WRAPPERS: ReadonlySet<string> = new Set(
  'npx bunx pnpm yarn exec env cross-env c8 nyc time nice'.split(' '),
);
const TEST_FILE = /(?:^|\/)(?:tests?|__tests__|spec)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/;

const PIECE = /"(?:\\.|[^"\\])*"|'[^']*'|&&|\|\||[;|&()\n]|[^\s;|&()"']+/g;
const BETWEEN: ReadonlySet<string> = new Set(['&&', '||', ';', '|', '&', '(', ')', '\n']);

const stepsOf = (command: string): readonly (readonly string[])[] =>
  (command.match(PIECE) ?? [])
    .reduce<string[][]>(
      (found, piece) => {
        if (BETWEEN.has(piece)) found.push([]);
        else found.at(-1)?.push(piece.replace(/^(["'])([\s\S]*)\1$/, '$2'));
        return found;
      },
      [[]],
    )
    .filter((words) => words.length > 0);

const nameOf = (word: string): string =>
  (word.split(/[\\/]/).pop() ?? '').replace(/\.(?:cmd|exe|[cm]?js)$/, '');

const isBefore = (word: string): boolean =>
  WRAPPERS.has(nameOf(word)) || /^(?:-|\w+=|\d+$)/.test(word);

// The program a step runs, past what only wraps it.
const programOf = (words: readonly string[]): readonly string[] => {
  const at = words.findIndex((word) => !isBefore(word));
  return at < 0 ? words : words.slice(at);
};

const isReadable = ([program = '', ...rest]: readonly string[]): boolean => {
  if (READABLE.has(nameOf(program))) return true;
  if (nameOf(program) !== 'node') return false;
  const script = rest.find((word) => !word.startsWith('-'));
  if (rest.includes('--test') || script === undefined) return rest.includes('--test');
  return TEST_FILE.test(script) || READABLE.has(nameOf(script));
};

// The script that `npm test` or `npm run x` runs, and null for any other step.
const scriptOf = (words: readonly string[]): string | null => {
  const [program, ...rest] = words;
  const isElsewhere = words.some((word) => /^(?:-w|--workspaces?|--prefix)\b/.test(word));
  if (program !== 'npm' || isElsewhere) return null;
  const [verb, name] = rest.filter((word) => !word.startsWith('-'));
  if (verb === 'test' || verb === 't') return 'test';
  return verb === 'run' || verb === 'run-script' ? (name ?? null) : null;
};

type Where = {
  readonly scriptsAt: ScriptsAt;
  readonly folder: string;
  readonly seen: ReadonlySet<string>;
};

const NONE: Steps = { checkers: [], unreadable: [] };

const merged = (all: readonly Steps[]): Steps => ({
  checkers: [...new Set(all.flatMap(({ checkers }) => checkers))],
  unreadable: [...new Set(all.flatMap(({ unreadable }) => unreadable))],
});

const followed = (name: string, { scriptsAt, folder, seen }: Where): Steps | null => {
  const scripts = scriptsAt(folder);
  const key = `${folder}\u0000${name}`;
  if (!Object.hasOwn(scripts, name)) return null;
  if (seen.has(key)) return NONE;
  const inside = { scriptsAt, folder, seen: new Set([...seen, key]) };
  const runs = [`pre${name}`, name, `post${name}`].map((each) => scripts[each] ?? '');
  return merged(runs.map((command) => readSteps(command, inside)));
};

const oneStep = (words: readonly string[], where: Where): Steps => {
  const script = scriptOf(words);
  const inside = script === null ? null : followed(script, where);
  if (inside) return inside;
  const program = programOf(words);
  const name = nameOf(program[0] ?? '');
  return {
    checkers: CHECKERS.has(name) ? [name] : [],
    unreadable: isReadable(program) ? [] : [words.join(' ')],
  };
};

const readSteps = (command: string, where: Where): Steps => {
  const folders = [where.folder];
  const found = stepsOf(command).map((words) => {
    const folder = folders.at(-1) ?? '';
    if (words[0] !== 'cd') return oneStep(words, { ...where, folder });
    folders.push(folder === '' ? (words[1] ?? '') : `${folder}/${words[1] ?? ''}`);
    return NONE;
  });
  return merged(found);
};

export const stepsIn = (command: string, scriptsAt: ScriptsAt): Steps =>
  readSteps(command, { scriptsAt, folder: '', seen: new Set() });
