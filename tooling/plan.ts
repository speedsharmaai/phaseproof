// What gets built, as data. build.ts does the building.
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SHIPPED_ENTRIES = {
  'bin/phaseproof.mjs': 'src/entries/bin.ts',
  'scripts/hook.mjs': 'src/entries/hook.ts',
  'scripts/post.mjs': 'src/entries/post.ts',
  'scripts/stop.mjs': 'src/entries/stop.ts',
  'scripts/session.mjs': 'src/entries/session.ts',
  'scripts/phaseproof.mjs': 'src/entries/phaseproof.ts',
  'scripts/lib/run-check.mjs': 'src/entries/run-check.ts',
} as const;

export const SHIPPED_FOLDERS = ['bin', 'scripts'] as const;

// Git reads this one as it is, so no build writes it.
const KEPT_FILES: readonly string[] = ['scripts/lib/empty.order'];

// Programs a test starts, and what a program run by hand needs built. All are paths under tests/.
const TEST_PROGRAMS = ['fixtures/cli-child.mjs', 'internals/lib/sim/compose.mjs'] as const;

// It runs from its own source, so that it needs no build.
export const UNBUNDLED_TEST = 'shipped.test.mjs';

export const banner = (source: string): string =>
  `// Built from ${source} by \`node tooling/build.ts\`. Change the source, not this file.`;

export const testSources = (names: readonly string[]): readonly string[] => [
  ...names.filter((name) => name.endsWith('.test.mjs') && name !== UNBUNDLED_TEST),
  ...TEST_PROGRAMS,
];

type GitFiles = { readonly tracked: readonly string[]; readonly ignored: readonly string[] };

const isOwnMap = (file: string): boolean =>
  file.endsWith('.map') && Object.hasOwn(SHIPPED_ENTRIES, file.slice(0, -'.map'.length));

// Files in the shipped folders that no entry builds. Only what git tracks, or a map left by a
// coverage run, may be removed. Anything else is someone's work, unless git ignores it.
export const strays = (
  found: readonly string[],
  { tracked, ignored }: GitFiles,
): { readonly remove: readonly string[]; readonly refuse: readonly string[] } => {
  const unbuilt = found.filter(
    (file) => !Object.hasOwn(SHIPPED_ENTRIES, file) && !KEPT_FILES.includes(file),
  );
  const remove = unbuilt.filter((file) => tracked.includes(file) || isOwnMap(file));
  return {
    remove,
    refuse: unbuilt.filter((file) => !remove.includes(file) && !ignored.includes(file)),
  };
};

// A test finds its fixtures from its own location, so the bundle keeps the source file's.
export const sourceLocation = (file: string): Readonly<Record<string, string>> => ({
  'import.meta.url': JSON.stringify(pathToFileURL(file).href),
  'import.meta.filename': JSON.stringify(file),
  'import.meta.dirname': JSON.stringify(dirname(file)),
});

export const repoRoot = (toolingFile: string): string => fileURLToPath(new URL('../', toolingFile));
