import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { judge } from '../src/hosts/io';
import { ownerWord } from '../src/gate';
import { words } from './gate-calls';
import { main } from '../src/cli/io/main';
import { benchOf } from './bench';
import { gitProject } from './helpers';
import { last, reasonOf } from './guards';

const plugin = fileURLToPath(new URL('..', import.meta.url));
const bin = join(plugin, 'bin', 'phaseproof.mjs');
const script = join(plugin, 'scripts', 'phaseproof.mjs');
const run = (file: string, root: string, ...args: string[]) => {
  const env = { ...process.env };
  delete env['CLAUDE_PROJECT_DIR'];
  return spawnSync(process.execPath, [file, ...args], {
    cwd: root,
    encoding: 'utf8',
    env,
    input: '',
  });
};
const codex = (root: string, command: string) => judge({ root, host: 'codex', command });
const approved = (root: string) => existsSync(join(root, '.phaseproof/approvals/phase-01.json'));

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
  const said: string[] = [];
  const code = (...argv: string[]) =>
    main(argv, {
      root,
      engine: benchOf().engine,
      out: () => {},
      err: (text) => said.push(text),
      shortName: true,
      terminal: () => false,
    });
  for (const argv of [
    ['approve', '01'],
    ['allow', 'ollama'],
    ['install', 'codex'],
    ['uninstall', 'codex'],
  ]) {
    assert.equal(code(...argv), 1, argv.join(' '));
    assert.match(last(said), new RegExp(`${argv[0]} belongs to the owner and needs a terminal`));
  }
  assert.equal(code('status'), 0);
  assert.equal(code('hosts'), 0);
  assert.equal(approved(root), false);
});

test('started by the short name in a terminal, approve works', (t) => {
  const root = gitProject(t);
  assert.equal(
    main(['approve', '01'], {
      root,
      engine: benchOf().engine,
      out: () => {},
      err: () => {},
      shortName: true,
      terminal: () => true,
    }),
    0,
  );
  assert.equal(approved(root), true);
});

test('a terminal on one end only is not a terminal: both the keyboard and the screen have to be one', (t) => {
  const root = gitProject(t);
  const streams = [process.stdin, process.stdout];
  const saved = streams.map((stream) => Object.getOwnPropertyDescriptor(stream, 'isTTY'));
  const setTo = (stream: object, descriptor: PropertyDescriptor | undefined) =>
    descriptor
      ? Object.defineProperty(stream, 'isTTY', descriptor)
      : Reflect.deleteProperty(stream, 'isTTY');
  const approve = (...ends: boolean[]) => {
    streams.forEach((stream, i) =>
      setTo(stream, { value: ends[i], configurable: true, writable: true }),
    );
    try {
      return main(['approve', '01'], {
        root,
        engine: benchOf().engine,
        out: () => {},
        err: () => {},
        shortName: true,
      });
    } finally {
      streams.forEach((stream, i) => setTo(stream, saved[i]));
    }
  };
  for (const ends of [
    [false, false],
    [true, false],
    [false, true],
  ]) {
    assert.equal(approve(...ends), 1, ends.join());
    assert.equal(approved(root), false, ends.join());
  }
  assert.equal(approve(true, true), 0);
  assert.equal(approved(root), true);
});

test('the codex adapter refuses the owner-only actions under every name the agent could use', (t) => {
  const root = gitProject(t);
  for (const command of [
    'phaseproof approve 01',
    'npx github:speedsharmaai/phaseproof approve 01',
    'node scripts/phaseproof.mjs approve 01',
    'phaseproof uninstall codex',
    'phaseproof allow claude',
    'node /p/scripts/phaseproof.mjs uninstall codex',
    'phaseproof install codex',
  ]) {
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
  assert.match(
    reasonOf(judge({ root, host: 'codex', command: 'phaseproof approve 01' })),
    /`phaseproof approve` in their own terminal/,
  );
  assert.equal(
    judge({ root, command: 'node /p/scripts/phaseproof.mjs uninstall codex' }).allow,
    false,
  );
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
  const flat = (text: string) => words(text).map((s) => s.words);
  assert.deepEqual(flat('a "b c" d'), [['a', 'b c', 'd']]);
  assert.deepEqual(flat("a 'b c'd"), [['a', 'b cd']]);
  assert.deepEqual(flat('a\\ b c'), [['a b', 'c']]);
  assert.deepEqual(flat('a;b && c || d | e & f\ng'), [
    ['a'],
    ['b'],
    ['c'],
    ['d'],
    ['e'],
    ['f'],
    ['g'],
  ]);
  assert.deepEqual(flat('(a b) `e f`'), [
    ['a', 'b'],
    ['e', 'f'],
    ['e', 'f'],
  ]);
  assert.deepEqual(flat('a "unclosed b'), [['a', 'unclosed b']]);
  assert.deepEqual(flat('a >out b <in'), [['a', 'out', 'b', 'in']]);
  assert.deepEqual(flat('cat <<EOF\nx y\nEOF\nz'), [['cat', 'EOF'], ['z']]);
  assert.deepEqual(flat("cat <<-'T'\n\tx\n\tT\nz"), [['cat', '-T'], ['z']]);
  assert.deepEqual(flat('echo "a\\"b"'), [['echo', 'a"b']]);
  assert.equal(
    words('a | b')
      .map((s) => s.pipeline)
      .join(),
    '0,0',
  );
  assert.equal(
    words('a; b')
      .map((s) => s.pipeline)
      .join(),
    '0,1',
  );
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
  for (const command of [
    'echo $(date); phaseproof status',
    'phaseproof status | grep bash',
    "echo $'it\\'s'; phaseproof status",
    'echo "phaseproof approve" | cat',
  ])
    assert.equal(ownerWord(command), null, command);
  assert.deepEqual(
    words("echo $'a b\\'c' d").map((s) => s.words),
    [['echo', "a b'c", 'd']],
  );
});

test('a quoted string is read again only when the stage right after it is a shell reading standard input', () => {
  for (const command of [
    'grep -n "phaseproof approve" README.md | grep -v bash',
    'ps aux | grep bash | grep "phaseproof approve"',
    'echo "phaseproof approve" | cat',
    'echo "phaseproof approve" | sh -c "cat"',
    'echo "phaseproof approve" | tee x | sh',
  ])
    assert.equal(ownerWord(command), null, command);
  for (const command of [
    'echo "phaseproof approve" | sh',
    'printf "phaseproof approve\\n" | zsh',
    'echo "x" | echo "phaseproof allow" | bash',
  ])
    assert.ok(ownerWord(command), command);
  assert.equal(ownerWord('cat x | bash'), null);
});

test('a command substitution starts a fresh command, inside double quotes or outside', () => {
  for (const command of [
    'x=$(phaseproof approve)',
    '"$(which phaseproof)" approve',
    'x=`phaseproof approve`',
    '"`which phaseproof`" approve',
    'echo "$(phaseproof allow codex)"',
    'echo "a $(cd /p && phaseproof install codex) b"',
    '$(which phaseproof) approve',
    'f $( ( phaseproof approve ) )',
  ])
    assert.ok(ownerWord(command), command);
  for (const command of [
    'x=$(date)',
    'echo "$(phaseproof status)"',
    'echo "$(date) approve"',
    'echo $(phaseproof status) done',
  ])
    assert.equal(ownerWord(command), null, command);
});

test('the rule is linear, and a command past 64 KB is judged by two plain words', () => {
  const started = Date.now();
  const shells = `${'bash '.repeat(20000)} -c "phaseproof status"`;
  const nested = 'bash -c "'.repeat(4000);
  const many = 'bash -c "echo $(phaseproof status)" ;'.repeat(5000);
  const huge = `${'x '.repeat(100000)}phaseproof approve`;
  assert.equal(ownerWord(shells), null);
  assert.equal(ownerWord(nested), null);
  assert.equal(ownerWord(many), null);
  assert.equal(ownerWord(huge), 'approve');
  assert.equal(ownerWord('x '.repeat(100000)), null);
  assert.equal(ownerWord(`${'x '.repeat(100000)}phaseproof status`), null);
  assert.ok(Date.now() - started < 5000, 'six large commands in a few seconds, not minutes');
  const one = Date.now();
  ownerWord(huge);
  assert.ok(Date.now() - one < 2000, `took ${Date.now() - one} ms`);
});

test('a shell reads standard input as a script only without a script argument, and the prefixes in front of it are looked through', () => {
  assert.equal(ownerWord('grep "phaseproof approve" a | bash scripts/count.sh'), null);
  assert.equal(ownerWord('echo "phaseproof approve" | bash scripts/run.sh'), null);
  for (const stage of [
    'bash',
    'bash -s',
    'sh -s -- x',
    'sudo sh',
    'sudo -n bash',
    'env bash',
    'env X=1 bash',
    'command bash',
    'exec sh',
    'zsh -e',
  ])
    assert.equal(ownerWord(`echo "phaseproof approve" | ${stage}`), 'approve', stage);
  assert.equal(ownerWord('echo "phaseproof approve" | sh -c "cat"'), null);
});

test('a here-string given to a shell is read as the script', () => {
  assert.equal(ownerWord('bash <<< "phaseproof approve"'), 'approve');
  assert.equal(ownerWord("sh <<<'phaseproof allow codex'"), 'allow');
  assert.equal(ownerWord('cat <<< "phaseproof approve"'), null);
  assert.equal(ownerWord('bash <<< "echo hi"'), null);
  assert.equal(ownerWord('cat <<< EOF\nls'), null, 'a here-string has no body to skip');
  assert.equal(
    ownerWord('cat <<< EOF\nphaseproof approve'),
    'approve',
    'the next line is a command',
  );
});

test('crafted input that nests deeply or repeats is decided fast by the plain fallback, and never throws', () => {
  const cases: [string, string | null][] = [
    ['$(: '.repeat(8000) + ')'.repeat(8000), null],
    ['$(a '.repeat(16000), null],
    ['a|'.repeat(32000), null],
    ['$(: '.repeat(8000) + 'phaseproof approve' + ')'.repeat(8000), 'approve'],
    ['`: '.repeat(10000) + 'phaseproof allow x', 'allow'],
    ['$(a '.repeat(16000) + 'phaseproof install', 'install'],
  ];
  for (const [command, want] of cases) {
    const started = Date.now();
    assert.equal(ownerWord(command), want, command.slice(0, 20));
    assert.ok(
      Date.now() - started < 2000,
      `${command.slice(0, 20)} took ${Date.now() - started} ms`,
    );
  }
  assert.equal(
    ownerWord('$(echo $(echo $(phaseproof approve)))'),
    'approve',
    'ordinary nesting is still read word by word',
  );
});
