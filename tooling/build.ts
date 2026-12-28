// node tooling/build.ts [--shipped [--for-coverage] | --tests]. With no flag it builds both.
// --for-coverage is for coverage.ts and is never committed: it keeps unused code and adds maps.
// With unused code left out, c8 counts those source lines as covered.
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { rmSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import type { BuildOptions, Plugin } from 'esbuild';
import { requireTools } from './installed.ts';
import { banner, repoRoot, SHIPPED_ENTRIES, SHIPPED_FOLDERS } from './plan.ts';
import { sourceLocation, strays, testSources } from './plan.ts';

const ROOT = repoRoot(import.meta.url);
const TESTS = join(ROOT, 'tests');
const TEST_OUT = join(ROOT, '.build', 'tests');

requireTools(ROOT);
const { build, transform } = await import('esbuild');

const SHARED = {
  absWorkingDir: ROOT,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  charset: 'utf8',
  legalComments: 'inline',
  logLevel: 'warning',
  write: false,
} satisfies BuildOptions;

const save = (file: string, text: string): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

type Built = readonly (readonly [string, string])[];

const bundleShipped = async (
  output: string,
  source: string,
  forCoverage: boolean,
): Promise<Built> => {
  const result = await build({
    ...SHARED,
    entryPoints: [source],
    outfile: output,
    banner: { js: banner(source) },
    treeShaking: !forCoverage,
    sourcemap: forCoverage ? 'linked' : false,
    sourcesContent: false,
  });
  return result.outputFiles.map(({ path, text }) => [path, text.replaceAll('\r\n', '\n')]);
};

const filesIn = (folder: string): readonly string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length).replaceAll(sep, '/'));

// Without git, or outside a checkout, the list is empty and no stray is removed.
const gitFiles = (...which: readonly string[]): readonly string[] => {
  const args = ['ls-files', '-z', ...which, '--', ...SHIPPED_FOLDERS];
  const { stdout } = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return (stdout ?? '').split('\0').filter(Boolean);
};

// Asked before anything is written, so that a refusal leaves the folders as they were.
const straysToRemove = (): readonly string[] => {
  const { remove, refuse } = strays(SHIPPED_FOLDERS.flatMap(filesIn), {
    tracked: gitFiles(),
    ignored: gitFiles('--others', '--ignored', '--exclude-standard'),
  });
  if (refuse.length === 0) return remove;
  process.stderr.write(
    `${refuse.join(', ')}: no entry builds this and git does not track it. ` +
      'Move it out of the shipped folders, then build again.\n',
  );
  process.exit(1);
};

const buildShipped = async (forCoverage: boolean): Promise<void> => {
  const unbuilt = straysToRemove();
  const entries = Object.entries(SHIPPED_ENTRIES);
  const built = await Promise.all(
    entries.map(([output, source]) => bundleShipped(output, source, forCoverage)),
  );
  for (const [path, text] of built.flat()) save(path, text);
  chmodSync(join(ROOT, 'bin/phaseproof.mjs'), 0o755);
  for (const file of forCoverage ? [] : unbuilt) {
    process.stderr.write(`removed ${file}: no entry builds it\n`);
    rmSync(join(ROOT, file));
  }
};

const keepLocation: Plugin = {
  name: 'keep-location',
  setup(builder) {
    builder.onLoad({ filter: /\.(mjs|ts)$/ }, async ({ path }) => {
      if (!path.startsWith(`${TESTS}${sep}`)) return null;
      const source = readFileSync(path, 'utf8');
      // The map lets a failure name the line of this file and not of the rewritten text.
      const { code } = await transform(source, {
        define: { ...sourceLocation(path) },
        loader: path.endsWith('.ts') ? 'ts' : 'js',
        sourcefile: path,
        sourcemap: 'inline',
      });
      return { contents: code, loader: 'js' };
    });
  },
};

const buildTests = async (): Promise<void> => {
  const sources = testSources(readdirSync(TESTS)).filter((name) => existsSync(join(TESTS, name)));
  const result = await build({
    ...SHARED,
    entryPoints: sources.map((name) => `tests/${name}`),
    outbase: 'tests',
    outdir: TEST_OUT,
    outExtension: { '.js': '.mjs' },
    plugins: [keepLocation],
    treeShaking: false,
    sourcemap: 'inline',
    sourcesContent: false,
    // One test file writes a key twice, and editing tests is not this section's work.
    logOverride: { 'duplicate-object-key': 'silent' },
  });
  rmSync(TEST_OUT, { recursive: true, force: true });
  for (const file of result.outputFiles) save(file.path, file.text);
};

const MODES = {
  '': [true, false, true],
  '--shipped': [true, false, false],
  '--shipped --for-coverage': [true, true, false],
  '--tests': [false, false, true],
} as const;

const asked = process.argv.slice(2).join(' ');
const mode = Object.entries(MODES).find(([flags]) => flags === asked)?.[1];
if (!mode) {
  process.stderr.write('usage: node tooling/build.ts [--shipped [--for-coverage] | --tests]\n');
  process.exitCode = 2;
} else {
  const [shipped, forCoverage, tests] = mode;
  if (shipped) await buildShipped(forCoverage);
  if (tests) await buildTests();
}
