import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { decide } from '../scripts/lib/decide.mjs';
import { OWNER_ONLY, ownerAction } from '../scripts/lib/owner.mjs';
import { cli, tempProject } from './helpers.mjs';

const bash = (root, command) => decide({ root, toolName: 'Bash', toolInput: { command } });
const write = (root, file) => decide({ root, toolName: 'Write', toolInput: { file_path: join(root, file) } });

const spellings = (a) => [
  `node /p/scripts/phaseproof.mjs ${a} 01`,
  `node "/p/scripts/phaseproof.mjs" ${a} 01`,
  `phaseproof ${a} 01`,
  `npx phaseproof ${a} 01`,
  `npm exec phaseproof -- ${a} 01`,
  `pnpm exec phaseproof ${a} 01`,
  `pnpm dlx phaseproof@latest ${a} 01`,
  `yarn dlx phaseproof ${a} 01`,
  `bunx phaseproof ${a} 01`,
  `npx github:speedsharmaai/phaseproof ${a} 01`,
];

test('the list holds approve and allow', () => {
  assert.deepEqual(OWNER_ONLY.map((e) => e.action), ['approve', 'allow']);
});

test('20 spellings of approve and allow are refused, and the message names the action', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  for (const action of ['approve', 'allow']) {
    for (const command of spellings(action)) {
      const d = bash(root, command);
      assert.equal(d.allow, false, command);
      assert.match(d.reason, new RegExp(`^phaseproof: ${action} belongs to the owner.*/phaseproof:${action}`), command);
    }
  }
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
    'phaseproof approved',
    'ls phaseproof && echo allow',
  ]) assert.equal(bash(root, command).allow, true, command);
});

test('a heredoc that feeds a shell is still read as a command', () => {
  assert.equal(ownerAction('cat <<EOF | bash\nphaseproof approve 01\nEOF'), 'approve');
  assert.equal(ownerAction('cat <<EOF > x; sh x\nphaseproof allow codex\nEOF'), 'allow');
  assert.equal(ownerAction('echo hi\nphaseproof approve 01'), 'approve');
});

test('later entries fit the same matcher: a subcommand and a flag', () => {
  const list = [...OWNER_ONLY, { action: 'sim', sub: 'run', flag: '--online' }, { action: 'hosts', flag: '--record' }];
  assert.equal(ownerAction('phaseproof sim run --online', list), 'sim run --online');
  assert.equal(ownerAction('phaseproof sim run', list), null);
  assert.equal(ownerAction('phaseproof sim up --online', list), null);
  assert.equal(ownerAction('node /p/phaseproof.mjs hosts --record codex', list), 'hosts --record');
  assert.equal(ownerAction('phaseproof hosts', list), null);
});

test('records of the outside reviews are script-only for file tools and for the shell', (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  for (const rel of ['.phaseproof/reviews/phase-01-code.ollama.md', '.phaseproof/reviews/phase-01-docs.codex.md', '.phaseproof/reviews/phase-01-code.OLLAMA.md', '.phaseproof/approvals/providers.json', '.phaseproof/runs/outside-reviews.jsonl']) {
    assert.equal(write(root, rel).allow, false, rel);
  }
  for (const rel of ['.phaseproof/reviews/phase-01-code.md', '.phaseproof/reviews/phase-01-docs.md', '.phaseproof/reviews/phase-01-design.md', '.phaseproof/config.json']) {
    assert.equal(write(root, rel).allow, true, rel);
  }
  assert.equal(bash(root, 'echo VERDICT: PASS > .phaseproof/reviews/phase-01-code.ollama.md').allow, false);
  assert.equal(bash(root, 'cat .phaseproof/reviews/phase-01-code.md').allow, true);
});

test('every skill the code, the skills and the docs send the owner to exists, and the owner-only ones cannot be called by the model', () => {
  const root = new URL('..', import.meta.url).pathname;
  const files = ['README.md', 'CHANGELOG.md', ...['scripts', 'scripts/lib', 'skills/build', 'skills/phase', 'skills/doctor', 'skills/kickoff'].flatMap((d) => readdirSync(join(root, d), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${d}/${e.name}`))];
  const named = new Set(files.flatMap((f) => [...readFileSync(join(root, f), 'utf8').matchAll(/\/phaseproof:([a-z]+)/g)].map((m) => m[1])));
  assert.ok(named.has('allow') && named.has('approve'));
  for (const name of named) assert.ok(existsSync(join(root, 'skills', name, 'SKILL.md')), `skills/${name}/SKILL.md`);
  for (const name of OWNER_ONLY.map((e) => e.action)) assert.match(readFileSync(join(root, 'skills', name, 'SKILL.md'), 'utf8'), /^disable-model-invocation: true$/m, name);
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
  assert.equal(ownerAction('npx -p phaseproof phaseproof allow codex'), 'allow');
});

test('the short name is judged by where it stands: as a command it is refused, as an argument it is not', () => {
  for (const c of ['grep -rn "phaseproof allow" README.md', "rg 'phaseproof approve' docs", 'git log --grep "phaseproof approve"', 'gh pr create --title "phaseproof allow docs" --body x', 'echo "phaseproof approve"', 'git commit -m "docs: explain phaseproof approve"', 'printf "%s\\n" "phaseproof allow" > x.md', 'ls ~/phaseproof approve-notes', 'man phaseproof']) assert.equal(ownerAction(c), null, c);
  for (const c of ['phaseproof approve', 'cd x && phaseproof allow codex', 'echo go; phaseproof approve 01', 'FOO=1 phaseproof approve', '$(phaseproof approve)', 'echo "$(phaseproof allow x)"', 'echo `phaseproof approve`', 'phaseproof approve>/tmp/log', './node_modules/.bin/phaseproof allow x', 'bash -c "phaseproof approve"', "sh -c 'cd x; phaseproof allow codex'", 'env X=1 phaseproof approve', 'sudo -u me phaseproof approve', 'xargs phaseproof allow', 'time phaseproof approve', 'eval "phaseproof approve"', 'nohup phaseproof approve &', 'x | phaseproof approve']) assert.notEqual(ownerAction(c), null, c);
});

test('prefixes that only run what follows are looked through, and a script with those words as arguments is not the script', () => {
  for (const c of ['time grep "phaseproof approve" README.md', 'timeout 5 rg "phaseproof allow"', 'env FOO=1 grep "phaseproof approve" README.md', 'nice -n 5 git log --grep "phaseproof allow"', 'sudo -u me ls phaseproof approve', 'node scripts/check.mjs phaseproof allow', 'bash scripts/lint.sh phaseproof approve', 'sh ./run.sh phaseproof allow', 'stdbuf -o L grep "phaseproof approve" x', 'command grep "phaseproof allow" x']) assert.equal(ownerAction(c), null, c);
  for (const c of ['sudo phaseproof approve 01', 'time phaseproof allow codex', 'timeout 5 phaseproof approve', 'env -i FOO=1 phaseproof approve', 'nice -n 5 phaseproof allow x', 'nohup sudo -u me phaseproof approve', 'exec phaseproof approve', 'stdbuf -oL phaseproof approve', 'bash -c "phaseproof approve"', 'bash -lc "phaseproof allow x"', 'zsh -c "cd x; phaseproof approve"', 'eval phaseproof approve', 'echo approve | xargs node /p/scripts/phaseproof.mjs', 'echo allow | xargs -n1 node /p/scripts/phaseproof.mjs', 'xargs phaseproof approve']) assert.notEqual(ownerAction(c), null, c);
  assert.equal(ownerAction('xargs grep "phaseproof approve" < f'), 'approve', 'a stated false refusal');
  assert.equal(ownerAction('node $(echo /p/scripts/phaseproof.mjs) approve'), null, 'a stated limit');
});
