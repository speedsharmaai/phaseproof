// node tooling/check-graph.ts [root]: fails on an import that docs/code-rules.md does not allow.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { build } from 'esbuild';
import ts from 'typescript';
import { graphProblems, type Graph } from './graph.ts';
import { repoRoot } from './plan.ts';

const ROOT = resolve(process.argv[2] ?? repoRoot(import.meta.url));

const forward = (file: string): string => file.replaceAll(sep, '/');

const sources = (): readonly string[] =>
  readdirSync(join(ROOT, 'src'), { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory() && entry.name !== '.DS_Store')
    .map((entry) => forward(relative(ROOT, join(entry.parentPath, entry.name))));

// Every source file is an entry point, so a file nothing ships is checked as well.
const READABLE = /\.([cm]?[jt]s|[jt]sx|json)$/;
const CODE = /\.([cm]?[jt]s|[jt]sx)$/;

const bundled = async (files: readonly string[]): Promise<ReadonlyMap<string, string[]>> => {
  const { metafile } = await build({
    absWorkingDir: ROOT,
    entryPoints: files.filter((file) => READABLE.test(file)),
    outdir: join(ROOT, '.build', 'graph'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    metafile: true,
    write: false,
    logLevel: 'error',
  });
  return new Map(
    Object.entries(metafile.inputs).map(([file, input]) => [
      file,
      input.imports.filter((found) => !found.external).map((found) => found.path),
    ]),
  );
};

const resolveImport = (from: string, path: string): string | undefined => {
  const target = join(ROOT, dirname(from), path);
  const candidates = [target, `${target}.ts`, join(target, 'index.ts')];
  const found = candidates.find((file) => existsSync(file) && statSync(file).isFile());
  return found && forward(relative(ROOT, found));
};

// The bundler leaves out imports of types only, so the code is read as well.
const written = (file: string): readonly string[] => {
  if (!CODE.test(file)) return [];
  const { importedFiles } = ts.preProcessFile(readFileSync(join(ROOT, file), 'utf8'), true, true);
  return importedFiles
    .filter(({ fileName }) => fileName.startsWith('.'))
    .flatMap(({ fileName }) => resolveImport(file, fileName) ?? []);
};

const readGraph = async (): Promise<Graph> => {
  const files = sources();
  const fromBundler = await bundled(files);
  return new Map(
    files.map((file) => [file, new Set([...(fromBundler.get(file) ?? []), ...written(file)])]),
  );
};

const problems = graphProblems(await readGraph());
for (const problem of problems) process.stderr.write(`${problem}\n`);
process.stdout.write(`check-graph: ${problems.length} problem(s)\n`);
process.exitCode = problems.length > 0 ? 1 : 0;
