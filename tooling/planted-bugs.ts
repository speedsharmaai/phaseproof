// node tooling/planted-bugs.ts: breaks a copy of the source in twelve places, one at a time, and
// checks that a test notices each. Run it by hand after a change to the gate, the shell reader or
// the redaction; CI runs it once a week.
import { cpSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { requireTools } from './installed.ts';
import { repoRoot } from './plan.ts';
import { BUGS, testsFor, timesIn, type Bug } from './planted.ts';

const ROOT = repoRoot(import.meta.url);
const MODULES = join('tooling', 'node_modules');

type Ran = { readonly passed: boolean; readonly output: string };

const node = (copy: string, args: readonly string[]): Ran => {
  const options = { cwd: copy, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 } as const;
  const { status, stdout, stderr } = spawnSync(process.execPath, args, options);
  return { passed: status === 0, output: `${stdout ?? ''}${stderr ?? ''}` };
};

const filesToCopy = (): readonly string[] => {
  const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const { status, stdout } = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (status !== 0) throw new Error('git could not list the files to copy');
  return stdout.split('\0').filter(Boolean);
};

const makeCopy = (): string => {
  const copy = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-planted-')));
  for (const file of filesToCopy()) cpSync(join(ROOT, file), join(copy, file));
  symlinkSync(join(ROOT, MODULES), join(copy, MODULES), 'junction');
  return copy;
};

const buildAndTest = (copy: string, tests: readonly string[]): Ran => {
  const built = node(copy, ['tooling/build.ts']);
  // A bug that does not build proves nothing about the tests.
  if (!built.passed) throw new Error(`the build failed:\n${built.output}`);
  return node(copy, [
    '--test',
    '--test-reporter=tap',
    ...tests.map((name) => `.build/tests/${name}.test.mjs`),
  ]);
};

// By name, because a run can also fail without any test failing. A file that crashed or was ended is
// listed under its own name.
const failedIn = (output: string): readonly string[] =>
  [...output.matchAll(/^ *not ok \d+ - (.*)$/gm)].flatMap(([, name = '']) =>
    name.endsWith('.test.mjs') ? [] : [name],
  );

const noticedBy = (copy: string, { file, now, planted, tests }: Bug): readonly string[] => {
  const path = join(copy, file);
  const source = readFileSync(path, 'utf8');
  if (timesIn(source, now) !== 1) throw new Error(`${file} does not hold this once: ${now}`);
  writeFileSync(
    path,
    source.replace(now, () => planted),
  );
  const { output } = buildAndTest(copy, tests);
  writeFileSync(path, source);
  return failedIn(output);
};

const plantAll = (copy: string): number => {
  const clean = buildAndTest(copy, testsFor(BUGS));
  if (!clean.passed) throw new Error(`the tests fail without a bug:\n${clean.output}`);
  const results = BUGS.map((bug) => {
    const [name] = noticedBy(copy, bug);
    const line =
      name === undefined ? `MISSED   ${bug.what}` : `noticed  ${bug.what}\n           by: ${name}`;
    process.stdout.write(`${line}\n`);
    return name !== undefined;
  });
  return results.filter(Boolean).length;
};

requireTools(ROOT);
const copy = makeCopy();
try {
  const noticed = plantAll(copy);
  process.stdout.write(`${noticed} of ${BUGS.length} noticed\n`);
  process.exitCode = noticed === BUGS.length ? 0 : 1;
} finally {
  rmSync(copy, { recursive: true, force: true });
}
