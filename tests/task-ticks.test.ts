import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decide } from './gate-calls';
import { approvalFile } from '../src/phase';
import { scopeHash } from '../src/phase/io';
import { readJson, writeJson } from '../src/kernel/io';
import { sha256 } from '../src/kernel';
import { cli, PASS, put, tempProject } from './helpers';
import { checked, reasonOf } from './guards';
import { isRecord } from '../src/kernel';

const write = (root: string, rel: string) =>
  decide({ root, toolName: 'Write', toolInput: { file_path: join(root, rel) } });
const TASKS =
  '# Tasks\n\n## 1. Model\n- [ ] add the otp table\n- [ ] expire codes after 5 minutes\n\n**Check:** node --test\n';
function withTasks(t: TestContext, tasks = TASKS) {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-otp/scope.md', '# Phase 01\n');
  put(root, 'phases/phase-01-otp/tasks.md', tasks);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  assert.equal(cli(root, 'approve', '01').code, 0);
  return root;
}

test('ticking a task box keeps code open and the approval fresh', (t) => {
  const root = withTasks(t);
  put(
    root,
    'phases/phase-01-otp/tasks.md',
    TASKS.replace('- [ ] add', '- [x] add').replace('- [ ] expire', '- [X] expire'),
  );
  assert.equal(write(root, 'src/otp.js').allow, true);
  assert.match(cli(root, 'status').out, /approved {5}yes/);
});

test('a checkout that turns line endings into CRLF keeps the approval fresh', (t) => {
  const root = withTasks(t);
  put(root, 'phases/phase-01-otp/tasks.md', TASKS.replace(/\n/g, '\r\n'));
  assert.equal(write(root, 'src/otp.js').allow, true);
});

test('editing task text still closes code', (t) => {
  const root = withTasks(t);
  put(root, 'phases/phase-01-otp/tasks.md', TASKS.replace('5 minutes', '50 minutes'));
  assert.match(reasonOf(write(root, 'src/otp.js')), /scope changed after it was approved/);
});

test('ticking a box in scope.md is a scope change', (t) => {
  const root = withTasks(t);
  put(root, 'phases/phase-01-otp/scope.md', '# Phase 01\n\n- [ ] billing\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', `${PASS}\nwith billing line\n`);
  assert.equal(cli(root, 'approve', '01').code, 0);
  put(root, 'phases/phase-01-otp/scope.md', '# Phase 01\n\n- [x] billing\n');
  assert.equal(write(root, 'src/otp.js').allow, false);
});

test('a box only counts when it sits on its list item line', (t) => {
  const root = withTasks(t, `${TASKS}\n-\n[ ] = exported row\n`);
  put(root, 'phases/phase-01-otp/tasks.md', `${TASKS}\n-\n[x] = exported row\n`);
  assert.equal(write(root, 'src/otp.js').allow, false);
});

test('only a list-item checkbox is folded, not [x] elsewhere in the text', (t) => {
  const root = withTasks(t, `${TASKS}\nKeep the [ ] marker in the CSV export.\n`);
  put(root, 'phases/phase-01-otp/tasks.md', `${TASKS}\nKeep the [x] marker in the CSV export.\n`);
  assert.equal(write(root, 'src/otp.js').allow, false);
});

test('an approval made by 0.7.0 on ticked boxes stays valid', (t) => {
  const ticked = TASKS.replace('- [ ] add', '- [x] add');
  const root = withTasks(t, ticked);
  const dir = join(root, 'phases/phase-01-otp');
  const raw = sha256(
    ['scope.md', 'tasks.md', 'screens.md']
      .map((n) => `${n}\n${existsSync(join(dir, n)) ? readFileSync(join(dir, n), 'utf8') : ''}`)
      .join('\n---\n'),
  );
  writeJson(approvalFile(root, '01'), {
    ...checked(readJson(approvalFile(root, '01'), null), isRecord),
    scopeHash: raw,
  });
  assert.notEqual(raw, scopeHash(root, '01'));
  assert.equal(write(root, 'src/otp.js').allow, true);
  const again = cli(root, 'approve', '01');
  assert.equal(again.code, 0, again.err);
});

test('re-approving an untouched 0.7.0 phase with CRLF docs is not refused', (t) => {
  const root = withTasks(t, TASKS.replace(/\n/g, '\r\n'));
  const dir = join(root, 'phases/phase-01-otp');
  const raw = sha256(
    ['scope.md', 'tasks.md', 'screens.md']
      .map((n) => `${n}\n${existsSync(join(dir, n)) ? readFileSync(join(dir, n), 'utf8') : ''}`)
      .join('\n---\n'),
  );
  writeJson(approvalFile(root, '01'), {
    ...checked(readJson(approvalFile(root, '01'), null), isRecord),
    scopeHash: raw,
  });
  const r = cli(root, 'approve', '01');
  assert.equal(r.code, 0, r.err);
});
