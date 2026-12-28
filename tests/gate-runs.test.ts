import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { decide } from './gate-calls';
import { recordReview } from '../src/gate/io';
import { runFile, scopeCommands } from '../src/phase';
import { readJson } from '../src/kernel/io';
import { cli, PASS, put, tempProject, isList } from './helpers';
import { checked, dig, reasonOf } from './guards';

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

test('Gate runs keeps whole commands, inline or as a list, and skips ``` examples and comments', () => {
  assert.deepEqual(scopeCommands('**Gate runs:** `node --test a.test.js`', 'Gate runs'), [
    'node --test a.test.js',
  ]);
  assert.deepEqual(
    scopeCommands(
      '**Gate runs:**\n\n- npm test -- a,b\n- `grep "ok (1)" out.txt`\n\nmore',
      'Gate runs',
    ),
    ['npm test -- a,b', 'grep "ok (1)" out.txt'],
  );
  assert.deepEqual(
    scopeCommands('**Gate runs:** none\n<!--\n**Gate runs:** rm -rf /\n-->', 'Gate runs'),
    [],
  );
  assert.deepEqual(
    scopeCommands('```\n**Gate runs:** rm -rf x\n```\n**Gate runs:** npm test\n', 'Gate runs'),
    ['npm test'],
  );
  assert.deepEqual(
    scopeCommands(
      '**Gate runs:**\n- npm test\n```\nexample output\n```\n- deploy to prod\n',
      'Gate runs',
    ),
    ['npm test'],
  );
  assert.deepEqual(
    scopeCommands(
      'Expect ~~~300 lines~~ of change.\n\n**Gate runs:** node --test a.test.js\n',
      'Gate runs',
    ),
    ['node --test a.test.js'],
  );
  assert.deepEqual(scopeCommands('**Gate runs:** `npm test`, `npm run lint`', 'Gate runs'), [
    '`npm test`, `npm run lint`',
  ]);
  assert.deepEqual(scopeCommands('~~~\n**Gate runs:** shown at approve\n~~~\n', 'Gate runs'), [
    'shown at approve',
  ]);
});

test('the gate runs the phase commands too, and refuses when one fails', (t) => {
  const root = project(
    t,
    `${SCOPE}\n**Gate runs:** node -e "process.exit(require('fs').existsSync('done.txt') ? 0 : 1)"\n`,
  );
  const a = cli(root, 'approve');
  assert.match(a.out, /For this phase it also runs: \(1\) node -e/);
  review(root);
  const r = cli(root, 'gate');
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL node -e "process\.exit\(require/);
  assert.equal(checked(dig(readJson(runFile(root, '01'), null), 'results'), isList).length, 2);
  put(root, 'done.txt', 'yes');
  review(root);
  assert.equal(cli(root, 'gate').code, 0);
});

test('editing Gate runs after approval closes code like any scope change', (t) => {
  const root = project(t, `${SCOPE}\n**Gate runs:** node --test\n`);
  cli(root, 'approve');
  put(root, 'phases/phase-01-x/scope.md', `${SCOPE}\n**Gate runs:** true\n`);
  assert.match(
    reasonOf(
      decide({ root, toolName: 'Write', toolInput: { file_path: join(root, 'src/app.js') } }),
    ),
    /scope changed after it was approved/,
  );
});

test('phase commands alone are enough to run checks', (t) => {
  const root = project(t, `${SCOPE}\n**Gate runs:** node -e "process.exit(0)"\n`);
  put(root, '.phaseproof/config.json', '{"checks": []}');
  assert.match(
    cli(root, 'approve').out,
    /No project checks are configured\. For this phase it also runs/,
  );
  assert.equal(cli(root, 'check').code, 0);
});
