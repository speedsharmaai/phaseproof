// node tooling/build.ts [--shipped [--for-coverage] | --tests]. With no flag it builds both.
// --for-coverage is for coverage.ts and is never committed: it keeps unused code and adds maps.
// With unused code left out, c8 counts those source lines as covered.
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { rmSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { build, transform, type BuildOptions, type Plugin } from 'esbuild';
import { banner, repoRoot, SHIPPED_ENTRIES, SHIPPED_FOLDERS } from './plan.ts';
import { sourceLocation, strays, testSources } from './plan.ts';

const ROOT = repoRoot(import.meta.url);
const TESTS = join(ROOT, 'tests');
const TEST_OUT = join(ROOT, '.build', 'tests');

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

const buildShipped = async (forCoverage: boolean): Promise<void> => {
  const entries = Object.entries(SHIPPED_ENTRIES);
  const built = await Promise.all(
    entries.map(([output, source]) => bundleShipped(output, source, forCoverage)),
  );
  for (const [path, text] of built.flat()) save(path, text);
  chmodSync(join(ROOT, 'bin/phaseproof.mjs'), 0o755);
  const strayFiles = forCoverage ? [] : strays(SHIPPED_FOLDERS.flatMap(filesIn));
  for (const file of strayFiles) {
    process.stderr.write(`removed ${file}: no entry builds it\n`);
    rmSync(join(ROOT, file));
  }
};

const keepLocation: Plugin = {
  name: 'keep-location',
  setup(builder) {
    builder.onLoad({ filter: /\.mjs$/ }, async ({ path }) => {
      if (!path.startsWith(`${TESTS}${sep}`)) return null;
      const source = readFileSync(path, 'utf8');
      // The map lets a failure name the line of this file and not of the rewritten text.
      const { code } = await transform(source, {
        define: { ...sourceLocation(path) },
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
