import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { clean, exampleNames, inTmp, parseArgs, prepare } from './e2e/prepare-example.mjs';
import { PREPARE_EXAMPLE } from './places';
import type { Prepare } from './e2e/prepare-example.mjs';
import { parsed } from './helpers';
import { isRecord } from '../src/kernel';

const SCRIPT = fileURLToPath(new URL('../scripts/phaseproof.mjs', import.meta.url));
const PREPARE = PREPARE_EXAMPLE;
const cleanEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('CLAUDE')),
  );
const sh = (cwd: string, cmd: string, ...args: string[]) =>
  spawnSync(cmd, args, { cwd, encoding: 'utf8', env: cleanEnv() });
const gitOut = (cwd: string, ...args: string[]) => sh(cwd, 'git', ...args).stdout.trim();
const prepared = (t: TestContext, name: string, opts?: Prepare) => {
  const dir = prepare(name, opts);
  t.after(() => clean(dir));
  return dir;
};

test('the two examples are known', () => {
  assert.deepEqual(exampleNames().sort(), ['chat', 'orders']);
});

test('inTmp accepts a folder inside the temp directory and nothing else', (t) => {
  const inside = mkdtempSync(join(tmpdir(), 'phaseproof-example-'));
  t.after(() => rmSync(inside, { recursive: true, force: true }));
  assert.equal(inTmp(inside), true);
  assert.equal(inTmp(tmpdir()), false);
  assert.equal(inTmp(fileURLToPath(new URL('..', import.meta.url))), false);
  assert.equal(inTmp(join(inside, 'missing')), false);
  assert.equal(inTmp(join(tmpdir(), '..')), false);
});

test('parseArgs reads a name, --patch, --proof and --clean, and refuses the rest', () => {
  assert.deepEqual(parseArgs(['orders', '--patch', 'planted/rounding.patch', '--proof']), {
    name: 'orders',
    patch: 'planted/rounding.patch',
    proof: true,
    clean: null,
  });
  assert.equal(parseArgs(['--clean', '/x']).clean, '/x');
  assert.throws(() => parseArgs([]), /usage/);
  assert.throws(() => parseArgs(['orders', '--patch']), /needs a value/);
  assert.throws(() => parseArgs(['orders', 'chat']), /unexpected/);
  assert.throws(() => parseArgs(['orders', '--force']), /unexpected/);
});

test('a prepared copy is a git repo with one commit, phaseproof on, and phase 01 approved at that commit', (t) => {
  const dir = prepared(t, 'orders');
  assert.ok(inTmp(dir));
  assert.equal(gitOut(dir, 'log', '--oneline').split('\n').length, 1);
  const status = sh(dir, process.execPath, SCRIPT, 'status');
  assert.match(status.stdout, /approved\s+yes/);
  assert.match(status.stdout, /docs review\s+pass/);
  const approval = parsed(
    readFileSync(join(dir, '.phaseproof/approvals/phase-01.json'), 'utf8'),
    isRecord,
  );
  assert.equal(approval['base'], gitOut(dir, 'rev-parse', 'HEAD'));
  assert.ok(!existsSync(join(dir, 'node_modules')));
});

test('with --patch the patch is a second commit and the approval base stays at the first', (t) => {
  const dir = prepared(t, 'orders', { patch: 'planted/rounding.patch' });
  const log = gitOut(dir, 'log', '--format=%s').split('\n');
  assert.deepEqual(log, ['planted: rounding.patch', 'example: orders']);
  const approval = parsed(
    readFileSync(join(dir, '.phaseproof/approvals/phase-01.json'), 'utf8'),
    isRecord,
  );
  assert.equal(approval['base'], gitOut(dir, 'rev-parse', 'HEAD~1'));
  assert.match(readFileSync(join(dir, 'src/total.mjs'), 'utf8'), /cents \+= thousandthsToCents/);
});

test('each planted patch applies cleanly to its example, and the chat one changes the stylesheet', (t) => {
  const planted: [name: string, patch: string][] = [
    ['orders', 'planted/rounding.patch'],
    ['chat', 'planted/moved-button.patch'],
  ];
  for (const [name, patch] of planted) {
    const dir = prepared(t, name);
    const r = sh(dir, 'git', 'apply', '--check', join(dir, patch));
    assert.equal(r.status, 0, `${patch}: ${r.stderr}`);
  }
  const dir = prepared(t, 'chat', { patch: 'planted/moved-button.patch' });
  assert.match(readFileSync(join(dir, 'public/style.css'), 'utf8'), /flex-direction: column/);
});

const dockerAnswers = () =>
  spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 20000 }).status === 0;

test(
  '--proof adds the Proof line to the scope',
  {
    skip:
      !dockerAnswers() &&
      'both examples carry sim/, so approving with proof reads the compose config through Docker',
  },
  (t) => {
    assert.match(
      readFileSync(
        join(prepared(t, 'chat', { proof: true }), 'phases/phase-01-demo/scope.md'),
        'utf8',
      ),
      /\*\*Proof:\*\* required/,
    );
    assert.doesNotMatch(
      readFileSync(join(prepared(t, 'chat'), 'phases/phase-01-demo/scope.md'), 'utf8'),
      /Proof:/,
    );
  },
);

test('an unknown example, a patch outside the example and a missing patch are refused before anything is made', () => {
  assert.throws(() => prepare('nope'), /unknown example/);
  assert.throws(
    () => prepare('orders', { patch: '../chat/planted/moved-button.patch' }),
    /not a file inside examples\/orders/,
  );
  assert.throws(() => prepare('orders', { patch: 'planted/none.patch' }), /not a file inside/);
});

test('clean removes a prepared copy and refuses any other folder', (t) => {
  const dir = prepare('chat');
  clean(dir);
  assert.equal(existsSync(dir), false);
  assert.throws(() => clean(fileURLToPath(new URL('..', import.meta.url))), /refusing to remove/);
  const other = mkdtempSync(join(tmpdir(), 'unrelated-'));
  t.after(() => rmSync(other, { recursive: true, force: true }));
  writeFileSync(join(other, 'keep.txt'), 'x');
  assert.throws(() => clean(other), /refusing to remove/);
  assert.ok(existsSync(join(other, 'keep.txt')));
});

test('the command line prints just the path, and --clean removes it', () => {
  const made = sh(process.cwd(), process.execPath, PREPARE, 'chat');
  assert.equal(made.status, 0, made.stderr);
  const dir = made.stdout.trim();
  assert.ok(existsSync(join(dir, '.git')));
  assert.equal(sh(process.cwd(), process.execPath, PREPARE, '--clean', dir).status, 0);
  assert.equal(existsSync(dir), false);
  const bad = sh(process.cwd(), process.execPath, PREPARE, 'nope');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /unknown example/);
});
