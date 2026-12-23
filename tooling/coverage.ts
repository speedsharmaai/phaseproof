// npm run coverage: what the bundled tests reach, mapped back to src/, against coverage.json.
//
// Many tests start the shipped files. For the run they are rebuilt with source maps and nothing
// left out, and as committed again at the end.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, sep } from 'node:path';
import { belowFloor, sourceFigures } from './coverage-floor.ts';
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

const judge = (testsFailed: boolean): number => {
  const summary = JSON.parse(readFileSync(join(OUT, 'coverage-summary.json'), 'utf8'));
  const floor = JSON.parse(readFileSync(join(ROOT, 'tooling', 'coverage.json'), 'utf8'));
  const figures = sourceFigures(summary, join(ROOT, 'src') + sep);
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

rmSync(OUT, { recursive: true, force: true });
process.exitCode = judge(measure());
