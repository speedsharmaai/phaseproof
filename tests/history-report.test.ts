import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { historyFile, readHistory, recordHistory, report } from '../src/reviews/io';
import { respond as post } from '../src/cli/io/post-tool';
import { cli, FAIL, PASS, put, tempProject } from './helpers';

const git = (root: string, ...args: string[]) =>
  spawnSync(
    'git',
    ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8' },
  );
const SCOPE = '# Phase 01\n\n**Goal:** g\n\n**Done when:** d\n';
function project(t: TestContext, scope = SCOPE) {
  const root = tempProject(t);
  git(root, 'init', '-q');
  put(root, 'src/app.js', 'export const app = 1;\n');
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-auth/scope.md', scope);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'init');
  return root;
}
const save = (root: string, kind: string, text: string) =>
  post(
    JSON.stringify({
      cwd: root,
      tool_name: 'Write',
      tool_input: { file_path: put(root, `.phaseproof/reviews/phase-01-${kind}.md`, text) },
    }),
    root,
  );

test('saving a review appends one history line per distinct review', (t) => {
  const root = project(t);
  save(root, 'docs', PASS);
  save(root, 'docs', PASS);
  save(root, 'code', FAIL);
  save(root, 'code', `${PASS}\n`);
  const h = readHistory(root);
  assert.deepEqual(
    h.map((e) => `${e.kind} ${e.verdict} ${e.blockers}`),
    ['docs PASS 0', 'code FAIL 1', 'code PASS 0'],
  );
  assert.equal(recordHistory(root, join(root, 'src/app.js')), false);
  assert.equal(recordHistory(tempProject(t), '.phaseproof/reviews/phase-01-code.md'), false);
  appendFileSync(historyFile(root), 'not json\n{"phase": 1}\n');
  assert.equal(readHistory(root).length, 3);
});

test('report shows each phase, its reviews and the blockers caught', (t) => {
  const root = project(t);
  save(root, 'docs', PASS);
  cli(root, 'approve');
  save(root, 'code', FAIL);
  save(root, 'code', 'VERDICT: FAIL\n- [blocker] a.js:1 x\n- [blocker] b.js:2 y\n');
  save(root, 'code', PASS);
  assert.equal(cli(root, 'gate').code, 0);
  cli(root, 'next');
  put(root, 'phases/phase-02-billing/scope.md', SCOPE);
  const r = report(root);
  assert.match(
    r,
    /^01 {5}auth {22}gate passed {2}3 reviews, 2 failed, 3 blocker findings; 0 gate warnings$/m,
  );
  assert.match(r, /^02 {5}billing {19}planning {5}-$/m);
  assert.match(
    r,
    /1 phase closed\. 4 reviews recorded \(docs, design and code\), 2 failed, 3 blocker findings across them, 0 gate warnings\./,
  );
  assert.match(r, /2 reviews failed before a gate/);
  assert.match(cli(root, 'report').out, /phaseproof report/);
});

test('report on a project with no history says when history starts', (t) => {
  const root = project(t);
  assert.match(report(root), /Review history is recorded from phaseproof 0\.7 on/);
  assert.match(cli(tempProject(t), 'report').err, /not tracked yet/);
});

test('reviews and folders with phase numbers phaseproof would not use stay out of the report', (t) => {
  const root = project(t);
  post(
    JSON.stringify({
      cwd: root,
      tool_name: 'Write',
      tool_input: { file_path: put(root, '.phaseproof/reviews/phase-1-code.md', FAIL) },
    }),
    root,
  );
  post(
    JSON.stringify({
      cwd: root,
      tool_name: 'Write',
      tool_input: { file_path: put(root, '.phaseproof/reviews/phase-001-code.md', FAIL) },
    }),
    root,
  );
  assert.deepEqual(
    readHistory(root).map((e) => e.phase),
    ['001'],
  );
  put(root, 'phases/phase-02.md', 'notes');
  mkdirSync(join(root, 'phases/phase-3-odd'));
  const r = report(root);
  assert.doesNotMatch(r, /^(1|02|3) {2,}/m);
});

test('a cut-off last history line does not swallow the next entry', (t) => {
  const root = project(t);
  save(root, 'docs', PASS);
  appendFileSync(historyFile(root), '{"phase":"01","kind":"co');
  save(root, 'code', FAIL);
  assert.deepEqual(
    readHistory(root).map((e) => e.kind),
    ['docs', 'code'],
  );
});

test('three-digit phases are recorded and reported; a dangling link or file in phases/ drops nothing', (t) => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  cli(root, 'init', '--check', 'node -e "0"', '--phase', '100');
  put(root, 'phases/phase-100-big/scope.md', SCOPE);
  post(
    JSON.stringify({
      cwd: root,
      tool_name: 'Write',
      tool_input: { file_path: put(root, '.phaseproof/reviews/phase-100-docs.md', PASS) },
    }),
    root,
  );
  assert.equal(readHistory(root).length, 1);
  put(root, 'phases/phase-101', 'a file, not a folder');
  put(root, 'phases/phase-103-c/scope.md', SCOPE);
  if (process.platform !== 'win32')
    symlinkSync(join(root, 'nowhere'), join(root, 'phases/phase-102-gone'));
  const r = report(root);
  assert.match(r, /^100 {4}big/m);
  assert.match(r, /^103 {4}c /m);
  assert.doesNotMatch(r, /^101 /m);
});
