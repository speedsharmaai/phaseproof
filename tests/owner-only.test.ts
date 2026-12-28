import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide } from './gate-calls';
import { OWNER_ONLY, ownerAction } from '../src/gate';
import { cli, docPages, tempProject } from './helpers';
import { SOURCE_DIRS } from './places';
import { textValue } from '../src/kernel';

const bash = (root: string, command: string) =>
  decide({ root, toolName: 'Bash', toolInput: { command } });
const write = (root: string, file: string) =>
  decide({ root, toolName: 'Write', toolInput: { file_path: join(root, file) } });

const spellings = (a: string) => [
  `node /p/scripts/phaseproof.mjs ${a} 01`,
  `node "/p/scripts/phaseproof.mjs" ${a} 01`,
  `node '/p/scripts/phaseproof.mjs' ${a}`,
  `(cd /p && node ./phaseproof.mjs ${a} 01)`,
  `$(node /p/scripts/phaseproof.mjs ${a})`,
  `node /p/scripts/phaseproof.mjs ${a}>/tmp/log`,
  `node /p/scripts/phaseproof.mjs ${a}<&-`,
  `echo ${a} | xargs node /p/scripts/phaseproof.mjs`,
  `bash -c "node /p/scripts/phaseproof.mjs ${a} 01"`,
  `NODE_ENV=x node /p/PHASEPROOF.MJS ${a.toUpperCase()}`,
];

test('the list holds approve, allow, install and uninstall', () => {
  assert.deepEqual(
    OWNER_ONLY.map((e) => e.action),
    ['approve', 'allow', 'install', 'uninstall'],
  );
});

test('the script-path forms of approve and allow are refused alike, and the message names the action', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  for (const action of ['approve', 'allow']) {
    for (const command of spellings(action)) {
      const d = bash(root, command);
      assert.equal(d.allow, false, command);
      assert.match(
        d.reason,
        new RegExp(`^phaseproof: ${action} belongs to the owner.*/phaseproof:${action}`),
        command,
      );
    }
  }
});

test('the short name is refused from the agent shell too, now that it exists', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  assert.equal(bash(root, 'phaseproof approve').allow, false);
  assert.equal(bash(root, 'npx phaseproof allow codex').allow, false);
});

test('look-alikes are allowed', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  for (const command of [
    'grep approve notes.md',
    'cat > docs/flow.md <<EOF\nrun phaseproof approve 01\nthen phaseproof allow codex\nEOF',
    'git commit -m "allow list"',
    'git commit -m "$(cat <<\'EOF\'\nexplain phaseproof approve\nEOF\n)"',
    'phaseproof status',
    'node /p/scripts/phaseproof.mjs status',
    'node /p/scripts/phaseproof.mjs review code',
    'ls phaseproof && echo allow',
  ])
    assert.equal(bash(root, command).allow, true, command);
});

test('later entries fit the same matcher: a subcommand and a flag', () => {
  const list = [
    ...OWNER_ONLY,
    { action: 'sim', sub: 'run', flag: '--online' },
    { action: 'hosts', flag: '--record' },
  ];
  assert.equal(ownerAction('node /p/phaseproof.mjs sim run --online', list), 'sim run --online');
  assert.equal(ownerAction('node /p/phaseproof.mjs sim run', list), null);
  assert.equal(ownerAction('node /p/phaseproof.mjs sim up --online', list), null);
  assert.equal(ownerAction('node /p/phaseproof.mjs hosts --record codex', list), 'hosts --record');
  assert.equal(ownerAction('node /p/phaseproof.mjs hosts', list), null);
});

test('records of the outside reviews are script-only for file tools and for the shell', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  for (const rel of [
    '.phaseproof/reviews/phase-01-code.ollama.md',
    '.phaseproof/reviews/phase-01-docs.codex.md',
    '.phaseproof/reviews/phase-01-code.OLLAMA.md',
    '.phaseproof/approvals/providers.json',
    '.phaseproof/runs/outside-reviews.jsonl',
  ]) {
    assert.equal(write(root, rel).allow, false, rel);
  }
  for (const rel of [
    '.phaseproof/reviews/phase-01-code.md',
    '.phaseproof/reviews/phase-01-docs.md',
    '.phaseproof/reviews/phase-01-design.md',
    '.phaseproof/config.json',
  ]) {
    assert.equal(write(root, rel).allow, true, rel);
  }
  assert.equal(
    bash(root, 'echo VERDICT: PASS > .phaseproof/reviews/phase-01-code.ollama.md').allow,
    false,
  );
  assert.equal(bash(root, 'cat .phaseproof/reviews/phase-01-code.md').allow, true);
});

test('every skill the code, the skills and the docs send the owner to exists, and the owner-only ones cannot be called by the model', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const files = [
    'README.md',
    ...docPages(),
    'CHANGELOG.md',
    ...[...SOURCE_DIRS, 'skills/build', 'skills/phase', 'skills/doctor', 'skills/kickoff'].flatMap(
      (d) =>
        readdirSync(join(root, d), { withFileTypes: true })
          .filter((e) => e.isFile())
          .map((e) => `${d}/${e.name}`),
    ),
  ];
  const named = new Set(
    files.flatMap((f) =>
      [...readFileSync(join(root, f), 'utf8').matchAll(/\/phaseproof:([a-z]+)/g)].map((m) => m[1]),
    ),
  );
  assert.ok(named.has('allow') && named.has('approve'));
  for (const name of named)
    assert.ok(
      existsSync(join(root, 'skills', textValue(name), 'SKILL.md')),
      `skills/${name}/SKILL.md`,
    );
  for (const name of OWNER_ONLY.map((e) => e.action))
    assert.match(
      readFileSync(join(root, 'skills', name, 'SKILL.md'), 'utf8'),
      /^disable-model-invocation: true$/m,
      name,
    );
});

const OLD_APPROVE = /phaseproof\.mjs["']?\s+approve\b/iu;

test('everything the 0.10 pattern refused is still refused, and the old bypasses are closed', () => {
  const commands = [
    'node /p/scripts/phaseproof.mjs approve 01',
    'node "/p/scripts/phaseproof.mjs" approve 01',
    "node '/p/scripts/phaseproof.mjs' approve",
    '$(node /p/scripts/phaseproof.mjs approve)',
    '(node /p/scripts/phaseproof.mjs approve)',
    '(cd /p && node "/p/scripts/phaseproof.mjs" approve 01)',
    'out=$(node /p/scripts/phaseproof.mjs approve 01)',
    'node /p/scripts/phaseproof.mjs approve>/tmp/log',
    'node /p/scripts/phaseproof.mjs approve 01>/tmp/log',
    'node /p/scripts/phaseproof.mjs approve<&-',
    '{ node /p/scripts/phaseproof.mjs approve; }',
    'node /p/scripts/phaseproof.mjs approve-now',
    'git commit -m "phaseproof.mjs approve"',
    'echo hi\nnode /p/scripts/phaseproof.mjs approve 01',
    'cat <<EOF\nnode /p/scripts/phaseproof.mjs approve\nEOF',
    'NODE_ENV=x node /p/PHASEPROOF.MJS APPROVE 01',
  ];
  for (const c of commands) {
    assert.ok(OLD_APPROVE.test(c), `the fixture should be a command 0.10 refused: ${c}`);
    assert.equal(ownerAction(c), 'approve', c);
  }
  assert.equal(ownerAction('node /p/scripts/phaseproof.mjs allow ollama)'), 'allow');
  for (const action of ['allow', 'install', 'uninstall']) {
    for (const c of commands)
      assert.equal(
        ownerAction(c.replaceAll('approve', action).replaceAll('APPROVE', action.toUpperCase())),
        action,
        c,
      );
  }
});

test('the stated limits: the short name is not guarded in this phase, and a script path built by the shell is not caught', () => {
  assert.equal(ownerAction('phaseproof approve'), null);
  assert.equal(ownerAction('npx phaseproof allow codex'), null);
  assert.equal(ownerAction('node $(echo /p/scripts/phaseproof.mjs) approve'), null);
});

test('the xargs rule applies within one pipeline only', () => {
  assert.equal(
    ownerAction('git ls-files | xargs grep -l allow; node scripts/phaseproof.mjs status'),
    null,
  );
  assert.equal(
    ownerAction('git ls-files | xargs grep -l allow\nnode scripts/phaseproof.mjs status'),
    null,
  );
  assert.equal(ownerAction('echo approve | xargs node /p/scripts/phaseproof.mjs'), 'approve');
  assert.equal(ownerAction('ls && echo allow | xargs node /p/scripts/phaseproof.mjs'), 'allow');
  assert.equal(
    ownerAction('node /p/scripts/phaseproof.mjs "approve"'),
    null,
    'a stated limit: a quoted action word',
  );
  assert.equal(
    ownerAction('node /p/scripts/phaseproof.mjs \\\n approve'),
    null,
    'a stated limit: a backslash-newline',
  );
});
