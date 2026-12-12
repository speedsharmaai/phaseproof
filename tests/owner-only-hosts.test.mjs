import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { judge } from '../scripts/lib/decide.mjs';
import { ownerWord, words } from '../scripts/lib/words.mjs';
import { main } from '../scripts/phaseproof.mjs';
import { gitProject, put } from './helpers.mjs';

const plugin = fileURLToPath(new URL('..', import.meta.url));
const bin = join(plugin, 'bin', 'phaseproof.mjs');
const script = join(plugin, 'scripts', 'phaseproof.mjs');
const run = (file, root, ...args) => {
  const env = { ...process.env };
  delete env.CLAUDE_PROJECT_DIR;
  return spawnSync(process.execPath, [file, ...args], { cwd: root, encoding: 'utf8', env, input: '' });
};
const codex = (root, command) => judge({ root, host: 'codex', command });
const approved = (root) => existsSync(join(root, '.phaseproof/approvals/phase-01.json'));

test('started by the short name with no terminal, approve exits non-zero and writes no approval', (t) => {
  const root = gitProject(t);
  const r = run(bin, root, 'approve', '01');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /approve belongs to the owner and needs a terminal/);
  assert.equal(approved(root), false);
});

test('started by the script path, as the approve skill does, approve needs no terminal', (t) => {
  const root = gitProject(t);
  const r = run(script, root, 'approve', '01');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(approved(root), true);
});

test('every owner-only action is refused by the short name without a terminal, and the others are not', (t) => {
  const root = gitProject(t);
  const code = (...argv) => main(argv, { root, out: () => {}, err: () => {}, shortName: true, terminal: () => false });
  for (const argv of [['approve', '01'], ['allow', 'ollama'], ['install', 'codex'], ['uninstall', 'codex']]) assert.equal(code(...argv), 1, argv.join(' '));
  assert.equal(code('status'), 0);
  assert.equal(code('hosts'), 0);
  assert.equal(approved(root), false);
});

test('started by the short name in a terminal, approve works', (t) => {
  const root = gitProject(t);
  assert.equal(main(['approve', '01'], { root, out: () => {}, err: () => {}, shortName: true, terminal: () => true }), 0);
  assert.equal(approved(root), true);
});

test('the codex adapter refuses the owner-only actions under every name the agent could use', (t) => {
  const root = gitProject(t);
  for (const command of ['phaseproof approve 01', 'npx github:speedsharmaai/phaseproof approve 01', 'node scripts/phaseproof.mjs approve 01', 'phaseproof uninstall codex', 'phaseproof allow claude', 'node /p/scripts/phaseproof.mjs uninstall codex', 'phaseproof install codex']) {
    const d = codex(root, command);
    assert.equal(d.allow, false, command);
    assert.match(d.reason, /belongs to the owner/, command);
  }
  assert.equal(codex(root, 'phaseproof status').allow, true);
});

test('on every host the short name is refused, and the Claude Code message still names the skill', (t) => {
  const root = gitProject(t);
  const d = judge({ root, command: 'phaseproof approve 01' });
  assert.equal(d.allow, false);
  assert.match(d.reason, /\/phaseproof:approve/);
  assert.doesNotMatch(d.reason, /terminal/);
  assert.match(judge({ root, host: 'codex', command: 'phaseproof approve 01' }).reason, /`phaseproof approve` in their own terminal/);
  assert.equal(judge({ root, command: 'node /p/scripts/phaseproof.mjs uninstall codex' }).allow, false);
  assert.equal(judge({ root, command: 'phaseproof status' }).allow, true);
});

const REFUSED = [
  'phaseproof approve 01',
  'sudo -n phaseproof approve 01',
  '{ phaseproof approve 01; }',
  'if true; then phaseproof approve 01; fi',
  'for i in 1; do phaseproof approve $i; done',
  'caffeinate -i phaseproof approve 01',
  'sudo -u root phaseproof allow codex',
  'env FOO=1 phaseproof approve',
  'time phaseproof uninstall codex',
  'phaseproof install codex',
  'echo y | phaseproof approve 01',
  'cd /p && phaseproof approve 01',
  '(phaseproof approve 01)',
  '$(phaseproof approve 01)',
  'phaseproof --quiet approve 01',
  'phaseproof "approve" 01',
  'npx phaseproof approve 01',
  'npx -y phaseproof@latest approve 01',
  'npx github:speedsharmaai/phaseproof approve 01',
  'pnpm dlx phaseproof approve 01',
  'bunx phaseproof allow codex',
  'yarn dlx phaseproof approve 01',
  'npm exec phaseproof -- approve 01',
  'node scripts/phaseproof.mjs uninstall codex',
  'sh -c "phaseproof approve 01"',
  "bash -lc 'phaseproof approve 01'",
  'zsh -c "cd /p; phaseproof allow x"',
  'eval "phaseproof approve 01"',
  'echo approve | xargs phaseproof',
  'cat names.txt | xargs -n1 phaseproof install',
];

const ALLOWED = [
  'grep "phaseproof approve" README.md',
  'npx vitest -t "phaseproof approve"',
  'git commit -m "docs: phaseproof approve and allow"',
  "git commit -m 'explain phaseproof install'",
  'phaseproof status',
  'phaseproof review code --outside-only',
  'phaseproof hosts',
  'phaseproof status && echo approve',
  'cd phaseproof && npm install',
  'ls phaseproof; npm install',
  'npm install phaseproof',
  'git log --grep="phaseproof allow"',
  'echo "run phaseproof approve yourself"',
  'cat phaseproof.md | grep install',
  'git -C ~/work/phaseproof status',
  'node --test tests/owner-only-hosts.test.mjs',
  'phaseproof gate 01 | grep approve',
  'sed -n "1,5p" docs/approve.md',
  'curl -s https://example.com/install.sh',
  'sh -c "echo phaseproof"',
  'cat > docs/flow.md <<EOF\nrun phaseproof approve 01\nEOF\nls',
];

test('the word rule refuses 30 unquoted spellings', () => {
  assert.equal(REFUSED.length, 30);
  for (const command of REFUSED) assert.ok(ownerWord(command), command);
});

test('the word rule allows 21 commands (20 that only quote the words, and a heredoc body) that only quote the words or put them in other places', () => {
  assert.equal(ALLOWED.length, 21);
  for (const command of ALLOWED) assert.equal(ownerWord(command), null, command);
});

test('the word rule names the action it found', () => {
  assert.equal(ownerWord('sudo phaseproof Uninstall codex'), 'uninstall');
  assert.equal(ownerWord('phaseproof approve allow'), 'approve');
  assert.equal(ownerWord('phaseproof status', ['status']), 'status');
  assert.equal(ownerWord('bash -c "bash -c \\"phaseproof approve\\""'), 'approve');
  assert.equal(ownerWord(''), null);
  assert.equal(ownerWord(undefined), null);
});

test('words reads quotes, escapes and separators', () => {
  const flat = (text) => words(text).map((s) => s.words);
  assert.deepEqual(flat('a "b c" d'), [['a', 'b c', 'd']]);
  assert.deepEqual(flat("a 'b c'd"), [['a', 'b cd']]);
  assert.deepEqual(flat('a\\ b c'), [['a b', 'c']]);
  assert.deepEqual(flat('a;b && c || d | e & f\ng'), [['a'], ['b'], ['c'], ['d'], ['e'], ['f'], ['g']]);
  assert.deepEqual(flat('(a b) `e f`'), [['a', 'b'], ['e', 'f']]);
  assert.deepEqual(flat('a "unclosed b'), [['a', 'unclosed b']]);
  assert.deepEqual(flat('a >out b <in'), [['a', 'out', 'b', 'in']]);
  assert.deepEqual(flat('cat <<EOF\nx y\nEOF\nz'), [['cat', 'EOF'], ['z']]);
  assert.deepEqual(flat('cat <<-\'T\'\n\tx\n\tT\nz'), [['cat', '-T'], ['z']]);
  assert.deepEqual(flat('echo "a\\"b"'), [['echo', 'a"b']]);
  assert.equal(words('a | b').map((s) => s.pipeline).join(), '0,0');
  assert.equal(words('a; b').map((s) => s.pipeline).join(), '0,1');
});

test('the named spellings: refs, suffixes, command extensions, -c forms, quoted strings piped into a shell, substitutions', () => {
  const refused = [
    'npx github:speedsharmaai/phaseproof#main approve 01',
    'npx git+https://github.com/speedsharmaai/phaseproof.git approve 01',
    'phaseproof.cmd approve 01',
    'phaseproof.js allow codex',
    'node phaseproof.mjs uninstall codex',
    './phaseproof.exe install codex',
    'bash -c -- "phaseproof approve 01"',
    "bash -c $'phaseproof approve 01'",
    'echo "phaseproof approve" | sh',
    'echo "phaseproof approve" | bash',
    'echo "phaseproof approve" | zsh',
    '$(which phaseproof) approve',
    '`which phaseproof` approve',
    "echo $'it\\'s'; phaseproof approve 01",
    '"phase""proof" approve',
  ];
  for (const command of refused) assert.ok(ownerWord(command), command);
  for (const command of ['echo $(date); phaseproof status', 'phaseproof status | grep bash', "echo $'it\\'s'; phaseproof status", 'echo "phaseproof approve" | cat']) assert.equal(ownerWord(command), null, command);
  assert.deepEqual(words("echo $'a b\\'c' d").map((s) => s.words), [['echo', "a b'c", 'd']]);
});
