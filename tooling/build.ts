// node tooling/build.ts [--shipped | --tests]. With no flag it builds both.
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

const bundleShipped = async (output: string, source: string): Promise<string> => {
  const result = await build({
    ...SHARED,
    entryPoints: [source],
    outfile: output,
    banner: { js: banner(source) },
  });
  const [built] = result.outputFiles;
  if (!built) throw new Error(`esbuild wrote nothing for ${source}`);
  return built.text.replaceAll('\r\n', '\n');
};

const filesIn = (folder: string): readonly string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length).replaceAll(sep, '/'));

const buildShipped = async (): Promise<void> => {
  const entries = Object.entries(SHIPPED_ENTRIES);
  const texts = await Promise.all(
    entries.map(async ([output, source]) => [output, await bundleShipped(output, source)] as const),
  );
  for (const [output, text] of texts) save(join(ROOT, output), text);
  chmodSync(join(ROOT, 'bin/phaseproof.mjs'), 0o755);
  for (const file of strays(SHIPPED_FOLDERS.flatMap(filesIn))) {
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
      const { code } = await transform(source, { define: { ...sourceLocation(path) } });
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
    sourcemap: 'inline',
    sourcesContent: false,
    // One test file writes a key twice, and editing tests is not this section's work.
    logOverride: { 'duplicate-object-key': 'silent' },
  });
  rmSync(TEST_OUT, { recursive: true, force: true });
  for (const file of result.outputFiles) save(file.path, file.text);
};

const flag = process.argv[2];
if (flag !== undefined && flag !== '--shipped' && flag !== '--tests') {
  process.stderr.write('usage: node tooling/build.ts [--shipped | --tests]\n');
  process.exitCode = 2;
} else {
  if (flag !== '--tests') await buildShipped();
  if (flag !== '--shipped') await buildTests();
}
