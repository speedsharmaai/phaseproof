import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { measure, recordReview } from '../src/gate/io';
import { overBudget } from '../src/gate';
import { gateFile } from '../src/phase';
import { readJson } from '../src/kernel/io';
import { scopeBudget } from '../src/phase/io';
import { cli, PASS, put, tempProject } from './helpers';
import { checked, dig, isText, listOfKind } from './guards';

const git = (root: string, ...args: string[]) =>
  spawnSync(
    'git',
    ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8' },
  );
const SCOPE = '# Phase 01\n\n**Goal:** g\n\n**Done when:** d\n';
function project(t: TestContext, scope: string) {
  const root = tempProject(t);
  git(root, 'init', '-q');
  put(root, 'src/app.js', 'export const app = 1;\n');
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-x/scope.md', scope);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'init');
  return root;
}
const review = (root: string) =>
  recordReview(root, put(root, '.phaseproof/reviews/phase-01-code.md', PASS));

test('Budget is read from scope.md in any order, and compared per limit', (t) => {
  const root = tempProject(t);
  put(root, 'phases/phase-01-x/scope.md', `${SCOPE}\n**Budget:** 8 files, 300 lines\n`);
  assert.deepEqual(scopeBudget(root, '01'), { lines: 300, files: 8 });
  put(root, 'phases/phase-01-x/scope.md', `${SCOPE}\n**Budget:** 40 lines\n`);
  assert.deepEqual(scopeBudget(root, '01'), { lines: 40, files: null });
  put(root, 'phases/phase-01-x/scope.md', `${SCOPE}\n**Budget:** none\n`);
  assert.equal(scopeBudget(root, '01'), null);
  const budgets: [line: string, want: number][] = [
    ['1,200 lines', 1200],
    ['2k LOC', 2000],
    ['~400 loc, 3 files', 400],
    ['1.5k lines', 1500],
  ];
  for (const [line, want] of budgets) {
    put(root, 'phases/phase-01-x/scope.md', `${SCOPE}\n**Budget:** ${line}\n`);
    assert.equal(scopeBudget(root, '01')?.lines, want, line);
  }
  assert.equal(
    overBudget({ lines: 10, files: null }, { lines: 11, files: 99 }),
    '11 lines (budget 10)',
  );
  assert.equal(overBudget({ lines: 10, files: 2 }, { lines: 10, files: 2 }), null);
  assert.equal(overBudget(null, { lines: 1, files: 1 }), null);
});

test('the gate warns, without refusing, when code outgrows the budget; docs do not count', (t) => {
  const root = project(t, `${SCOPE}\n**Budget:** 3 lines, 1 file\n`);
  assert.deepEqual(scopeBudget(root, '01'), { lines: 3, files: 1 });
  assert.match(cli(root, 'approve').out, /Budget: 3 lines, 1 file of code\./);
  put(root, 'src/app.js', 'export const app = 2;\n');
  put(root, 'docs/long.md', 'a\nb\nc\nd\ne\n');
  const base = dig(readJson(join(root, '.phaseproof/approvals/phase-01.json'), null), 'base');
  assert.deepEqual(measure(root, base), { lines: 2, files: 1 });
  assert.match(cli(root, 'status').out, /budget {7}2\/3 lines, 1\/1 files/);
  put(root, 'src/new.js', 'a\nb\nc\n');
  assert.deepEqual(measure(root, base), { lines: 5, files: 2 });
  assert.match(cli(root, 'status').out, /5\/3 lines, 2\/1 files, OVER/);
  review(root);
  const r = cli(root, 'gate');
  assert.equal(r.code, 0, r.err);
  assert.match(
    r.out,
    /this phase changed 5 lines \(budget 3\) and 2 files \(budget 1\)\. Split the rest/,
  );
  assert.match(
    checked(dig(readJson(gateFile(root, '01'), null), 'warnings'), listOfKind(isText)).join('\n'),
    /budget 3/,
  );
});

test('no budget, no git or a bad base measures nothing', (t) => {
  const root = project(t, SCOPE);
  assert.equal(scopeBudget(root, '01'), null);
  assert.equal(measure(root, 'nope'), null);
  assert.equal(measure(tempProject(t), 'abc1234'), null);
  cli(root, 'approve');
  assert.doesNotMatch(cli(root, 'status').out, /budget/);
});

test('a file moved with git counts once, with only its edited lines', (t) => {
  const root = project(t, SCOPE);
  put(
    root,
    'src/big.js',
    Array.from({ length: 500 }, (_, i) => `export const v${i} = ${i};`).join('\n') + '\n',
  );
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'big');
  const base = git(root, 'rev-parse', 'HEAD').stdout.trim();
  mkdirSync(join(root, 'lib'));
  assert.equal(git(root, 'mv', 'src/big.js', 'lib/big.js').status, 0);
  assert.deepEqual(measure(root, base), { lines: 0, files: 1 });
  git(root, 'commit', '-qm', 'move');
  assert.deepEqual(measure(root, base), { lines: 0, files: 1 });
});

test('big or binary untracked files count as files with no lines', (t) => {
  const root = project(t, SCOPE);
  const base = git(root, 'rev-parse', 'HEAD').stdout.trim();
  put(root, 'src/huge.js', 'x\n'.repeat(600 * 1024));
  put(root, 'src/blob.bin', 'a\0b\nc\n');
  assert.deepEqual(measure(root, base), { lines: 0, files: 2 });
});
