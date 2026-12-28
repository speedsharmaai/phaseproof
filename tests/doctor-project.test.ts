import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { doctor } from '../src/install/io';
import { cli, FAIL, PASS, put, tempProject, approvedProject, parsed } from './helpers';
import { isRecord } from '../src/kernel';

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
const levels = (found: readonly { readonly level: string; readonly text: string }[]) =>
  found.map((f) => `${f.level} ${f.text}`).join('\n');

test('doctor passes a healthy project and names what is missing', (t) => {
  const root = project(t);
  const plugin = tempProject(t);
  put(plugin, 'hooks/hooks.json', '{}');
  const found = doctor(root, { node: '22.1.0', pluginRoot: plugin });
  assert.equal(found.filter((f) => f.level === 'FAIL').length, 0, levels(found));
  assert.match(levels(found), /ok plugin hooks file found/);
  assert.match(levels(found), /ok gate runs 1 command/);
  const old = doctor(root, { node: '18.19.0', pluginRoot: tempProject(t) });
  assert.match(levels(old), /FAIL Node 18\.19\.0 is too old/);
  assert.match(levels(old), /FAIL no hooks\/hooks\.json/);
  put(root, '.phaseproof/config.json', '{"checks": "npm test", "docPaths": 3}');
  const broken = levels(doctor(root, { node: '22.1.0' }));
  assert.match(broken, /warn "checks" in \.phaseproof\/config\.json is not a list/);
  assert.match(broken, /warn "docPaths" .* defaults are used/);
  assert.match(broken, /FAIL no checks configured/);
  const r = cli(root, 'doctor');
  assert.equal(r.code, 1);
  assert.match(r.err, /problems? to fix/);
});

test('doctor flags scope gaps, bad locked tests, stale approvals and an ignored .phaseproof', (t) => {
  const root = project(t, '# Phase 01\n\n**Locked tests:** tests/missing.test.js\n');
  const unapproved = levels(doctor(root, { node: '22.1.0' }));
  assert.match(unapproved, /warn scope\.md of phase 01 has no \*\*Goal:\*\* line/);
  assert.match(unapproved, /FAIL locked test tests\/missing\.test\.js does not exist yet/);
  put(root, 'phases/phase-01-auth/scope.md', SCOPE);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  cli(root, 'approve');
  put(root, 'phases/phase-01-auth/scope.md', `${SCOPE}\nmore\n`);
  put(root, '.gitignore', '.phaseproof/\n');
  mkdirSync(join(root, 'phases/phase-01-extra'));
  const found = levels(doctor(root, { node: '22.1.0' }));
  assert.match(found, /warn phase 01 changed since approval/);
  assert.match(found, /warn \.phaseproof\/ is gitignored/);
  assert.match(found, /FAIL phase 01 has 2 folders/);
});

test('doctor outside git, untracked, and with a lost base', (t) => {
  const plain = tempProject(t);
  assert.match(
    levels(doctor(plain, { node: '22.1.0' })),
    /warn this folder is not a git repository[\s\S]*warn this project is not tracked/,
  );
  const root = project(t);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  cli(root, 'approve');
  const a = join(root, '.phaseproof/approvals/phase-01.json');
  put(
    root,
    '.phaseproof/approvals/phase-01.json',
    JSON.stringify({ ...parsed(readFileSync(a, 'utf8'), isRecord), base: 'b'.repeat(40) }),
  );
  assert.match(
    levels(doctor(root, { node: '22.1.0' })),
    /approval's base commit bbbbbbbbbbbb is gone/,
  );
});

test('doctor accepts a Done when list, checks its own hooks file, and names a broken config', (t) => {
  const root = project(t, '# Phase 01\n\n**Goal:** g\n\n**Done when:**\n1. a\n2. b\n');
  const fine = levels(doctor(root, { node: '22.1.0' }));
  assert.doesNotMatch(fine, /no \*\*Done when:\*\* line/);
  assert.match(fine, /ok plugin hooks file found/);
  put(root, '.phaseproof/config.json', '{"checks": ["npm test"],}');
  const found = levels(doctor(root, { node: '22.1.0' }));
  assert.match(found, /FAIL \.phaseproof\/config\.json cannot be read as JSON/);
  const r = cli(project(t), 'doctor');
  assert.equal(r.code, 0, r.err);
});

test('doctor survives a phases file and reports a block and a changed config', (t) => {
  const plainPhases = tempProject(t);
  git(plainPhases, 'init', '-q');
  cli(plainPhases, 'init', '--check', 'node -e "0"');
  put(plainPhases, 'phases', 'not a folder');
  assert.match(levels(doctor(plainPhases, { node: '22.1.0' })), /warn no phases\/ folder yet/);
  const root = project(t);
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  cli(root, 'approve');
  put(root, '.phaseproof/reviews/phase-01-code.md', FAIL);
  cli(root, 'block');
  put(root, '.phaseproof/config.json', '{"checks": ["true"]}');
  const found = levels(doctor(root, { node: '22.1.0' }));
  assert.match(found, /warn phase 01 is blocked/);
  assert.match(found, /warn the checks or doc paths changed since phase 01 was approved/);
});

test('doctor flags an empty Goal', (t) => {
  const root = project(t, '# Phase 01\n\n**Goal:**\n\n**Done when:** d\n');
  assert.match(
    levels(doctor(root, { node: '22.1.0' })),
    /warn \*\*Goal:\*\* in scope\.md of phase 01 is empty/,
  );
});

test('doctor warns when a setting forces every subagent onto one model', (t) => {
  const root = approvedProject(t);
  const warned = (env: NodeJS.ProcessEnv) =>
    doctor(root, { node: '22.1.0', env }).some(
      (f) => f.level === 'warn' && /MODEL_FORCE/.test(f.text),
    );
  assert.equal(
    warned({ CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1', CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet' }),
    true,
  );
  assert.equal(warned({ CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '0' }), false);
  assert.equal(warned({}), false);
});
