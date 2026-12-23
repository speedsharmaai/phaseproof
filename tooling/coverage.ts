// npm run coverage: what the bundled tests reach, mapped back to src/, against coverage.json.
//
// Many tests start the shipped files. For the run they are rebuilt with source maps and nothing
// left out, and as committed again at the end.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { belowFloor, hasOwnCode, sourceFigures, type Source } from './coverage-floor.ts';
import { requireTools } from './installed.ts';
import { repoRoot } from './plan.ts';

const ROOT = repoRoot(import.meta.url);
const OUT = join(ROOT, '.build', 'coverage');
const RAW = join(OUT, 'v8');
const C8 = join(ROOT, 'tooling', 'node_modules', 'c8', 'bin', 'c8.js');

// These measure a time, which coverage slows down. The ordinary test run still holds them.
const TIMED = [
  'hostile 1 MB inputs',
  'and a long one stays quick',
  'URL passwords, references and the net over every line',
];

const node = (args: readonly string[], env: NodeJS.ProcessEnv = process.env): number =>
  spawnSync(process.execPath, args, { cwd: ROOT, env, stdio: 'inherit' }).status ?? 1;

const build = (flags: readonly string[]): void => {
  if (node(['tooling/build.ts', ...flags])) throw new Error('the build failed');
};

const runTests = (): number => {
  const tests = readdirSync(join(ROOT, '.build', 'tests'))
    .filter((name) => name.endsWith('.test.mjs'))
    .map((name) => `.build/tests/${name}`);
  const env = { ...process.env, NODE_V8_COVERAGE: RAW };
  const skipped = TIMED.map((name) => `--test-skip-pattern=${name}`);
  return node(['--enable-source-maps', '--test', ...skipped, ...tests], env);
};

const report = (): void => {
  const included = ['.build/**', 'scripts/**', 'bin/**'].flatMap((glob) => ['-n', glob]);
  const code = node([
    C8,
    'report',
    '--temp-directory',
    RAW,
    '--report-dir',
    OUT,
    '--exclude=',
    '--reporter=json-summary',
    '--reporter=lcovonly',
    ...included,
  ]);
  if (code) throw new Error('c8 could not write the report');
};

// The source files with something to run, each with its length in lines.
const sources = async (): Promise<readonly Source[]> => {
  const { transform } = await import('esbuild');
  const files = readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(ts|mjs)$/.test(name))
    .map((name) => join(ROOT, 'src', name));
  const read = await Promise.all(
    files.map(async (file) => {
      const text = readFileSync(file, 'utf8');
      const { code } = await transform(text, { loader: file.endsWith('.ts') ? 'ts' : 'js' });
      const lines = text.replace(/\n$/, '').split('\n').length;
      return hasOwnCode(code) ? [{ file, lines }] : [];
    }),
  );
  return read.flat();
};

const judge = async (testsFailed: boolean): Promise<number> => {
  const summary = JSON.parse(readFileSync(join(OUT, 'coverage-summary.json'), 'utf8'));
  const floor = JSON.parse(readFileSync(join(ROOT, 'tooling', 'coverage.json'), 'utf8'));
  const figures = sourceFigures(summary, await sources());
  process.stdout.write(`src/: lines ${figures.lines}%, branches ${figures.branches}%\n`);
  const low = belowFloor(figures, floor);
  for (const line of low) process.stderr.write(`${line}\n`);
  return testsFailed || low.length > 0 ? 1 : 0;
};

const measure = (): boolean => {
  build(['--tests']);
  try {
    build(['--shipped', '--for-coverage']);
    const testsFailed = runTests() !== 0;
    report();
    return testsFailed;
  } finally {
    build(['--shipped']);
  }
};

requireTools(ROOT);
rmSync(OUT, { recursive: true, force: true });
process.exitCode = await judge(measure());
