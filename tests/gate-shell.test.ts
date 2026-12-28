// The shell reader: commands as words, and the owner-only action one runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCollector, HERE } from '../src/gate/shell/collector';
import { withoutHeredocs } from '../src/gate/shell/heredocs';
import { lexemes } from '../src/gate/shell/lexemes';
import { MAX_READ, ownerWord } from '../src/gate/shell/owner-word';
import { isPhaseproof, lastPart, nestedScripts, readsStdin } from '../src/gate/shell/programs';
import { readWords } from '../src/gate/shell/words';
import { onlineSim, OWNER_WORDS, ownerAction, ownerSkill } from '../src/gate/owner';

const commands = (text: string) => readWords(text).pipelines.flat();

test('every character of a command is in exactly one lexeme', () => {
  const text = 'a\\ b "c" $(d) $\'e\' <<< f && g || h |& `i` 😀\\';
  assert.equal(lexemes(text).join(''), text);
  assert.deepEqual(lexemes("$'x<<<<"), ["$'", 'x', '<<<', '<']);
  assert.deepEqual(lexemes(''), []);
});

test('the text of a here-document is left out, and what follows its delimiter is kept', () => {
  assert.equal(withoutHeredocs('cat <<EOF\nEOF) ; x'), 'cat <<EOF');
  assert.equal(withoutHeredocs('cat <<EOF\nbody\nEOF\n; x'), 'cat <<EOF\n\n; x');
  assert.equal(withoutHeredocs("a <<-'END-1'\nbody\n\tEND-1 \nb"), "a <<-'END-1'\n \nb");
  assert.equal(withoutHeredocs('a <<EOF\nnever closed'), 'a <<EOF');
  assert.equal(withoutHeredocs('a <<< x\nb'), 'a <<< x\nb');
});

test('quotes make one word and keep what is in them', () => {
  assert.deepEqual(commands(`'a b'c "d;e" $'f\\'g' h\\ i ''`), [['a bc', 'd;e', "f'g", 'h i', '']]);
  assert.deepEqual(commands(`'a\\'b '$(x)' "\\$y \\z" "$'"`), [['a\\b', '$(x)', '$y \\z', "$'"]]);
  assert.deepEqual(commands('a\\\nb c\\'), [['ab', 'c']]);
});

test('a lone backslash at the end of an open double quote stays a backslash', () => {
  assert.deepEqual(commands('"a\\'), [['a\\']]);
});

test('a substitution is its own command, and its last words count around it too', () => {
  assert.deepEqual(commands('a$(b)c "g $(h) i"'), [['b'], ['h'], ['b', 'ac', 'h', 'g  i']]);
  assert.deepEqual(commands('x $(b; c d) y'), [['b'], ['c', 'd'], ['x', 'c', 'd', 'y']]);
  assert.deepEqual(commands('x `open'), [['open'], ['x', 'open']]);
  assert.deepEqual(commands('( a ) ; (b)'), [['a'], ['b']]);
});

test('pipes share a pipeline and the other separators end it; <<< marks the next word', () => {
  const { pipelines } = readWords('a | b && c & d; e || f');
  assert.deepEqual(pipelines, [[['a'], ['b']], [['c']], [['d']], [['e']], [['f']]]);
  assert.deepEqual(commands('bash <<< ; "x y"'), [['bash'], [`${HERE}x y`]]);
});

test('past 200 substitutions inside each other the reader says it gave up', () => {
  assert.equal(readWords('$('.repeat(200)).hasOverflowed, false);
  assert.equal(readWords('$('.repeat(201)).hasOverflowed, true);
});

test('the reader stays quick on a megabyte of anything', { timeout: 10_000 }, () => {
  for (const unit of ['a ', '"', '$(', ')', '\\', '<<a\n', '`', 'x'])
    readWords(unit.repeat(1_000_000 / unit.length));
});

test('a here-string marks the next word to be completed, wherever that is', () => {
  assert.deepEqual(commands('a <<< x y'), [['a', `${HERE}x`, 'y']]);
  assert.deepEqual(commands('a <<<; b'), [['a'], [`${HERE}b`]]);
  assert.deepEqual(commands('a <<< p$(q)'), [[`${HERE}q`], ['a', `${HERE}q`, 'p']]);
  assert.deepEqual(commands('a <<< $(b <<< c)'), [
    [`${HERE}b`, `${HERE}c`],
    ['a', `${HERE}b`, `${HERE}c`],
  ]);
  assert.deepEqual(commands('<<< <<< x'), [[`${HERE}x`]]);
});

test('the collector joins pieces into words and words into commands', () => {
  const into = createCollector();
  into.add('a');
  into.add('b');
  into.endWord();
  into.feedNextWord();
  into.open();
  into.add('c');
  into.close();
  into.endCommand(true);
  into.add('d');
  assert.deepEqual(into.finish(), [[[`${HERE}c`], ['ab', `${HERE}c`]], [['d']]]);
});

test('words are known as phaseproof, as scripts for a shell, and as a shell that reads input', () => {
  for (const word of [
    'phaseproof',
    '/a/PhaseProof.mjs',
    'phaseproof@1.0.3',
    'github:x/phaseproof#main',
  ])
    assert.ok(isPhaseproof(word), word);
  assert.ok(!isPhaseproof('phaseproofs'));
  assert.equal(lastPart('/bin/BASH'), 'bash');
  assert.deepEqual(
    nestedScripts(['bash', `${HERE}a b`, '-lc', '--', 'c d', '-c', 'not read', 'eval', 'e', 'f']),
    ['a b', 'c d', 'e f'],
  );
  assert.deepEqual(nestedScripts(['sh', '-c']), []);
  for (const words of [['bash'], ['sudo', 'sh', '-s', 'x'], ['A=1', 'env', 'zsh', '-x']])
    assert.ok(readsStdin(words), words.join(' '));
  for (const words of [['ls'], ['bash', 'a.sh'], ['bash', '-c', 'x'], ['echo', 'sh']])
    assert.ok(!readsStdin(words), words.join(' '));
});

test('an owner action is found through shells, eval, pipes and xargs', () => {
  for (const command of [
    'phaseproof approve',
    'bash -c "phaseproof approve"',
    'echo "phaseproof approve" | sh',
    'echo approve | xargs phaseproof',
    'eval phaseproof approve',
  ]) {
    assert.equal(ownerWord(command), 'approve', command);
  }
  assert.equal(ownerWord('echo "phaseproof approve"'), null);
  assert.equal(ownerWord(`${'x '.repeat(MAX_READ)}PHASEPROOF then Allow`), 'allow');
  assert.equal(ownerWord(`${'x '.repeat(MAX_READ)}approve`), null);
  assert.equal(ownerWord(undefined), null);
});

test('the script spelled plainly names its action, and only with its sub and flag', () => {
  assert.equal(ownerAction('node "/p/phaseproof.mjs" -- APPROVE 01'), 'approve');
  assert.equal(ownerAction('node phaseproof.mjs sim run --online'), 'sim run --online');
  assert.equal(ownerAction('node phaseproof.mjs sim run; x --online'), null);
  assert.equal(ownerAction('echo allow | xargs node phaseproof.mjs'), 'allow');
  assert.equal(ownerAction(null), null);
  assert.ok(onlineSim('sim', ['up', '--online']));
  assert.ok(!onlineSim('sim', ['status', '--online']));
  assert.equal(ownerSkill('sim run --online'), '/phaseproof:sim');
  assert.deepEqual([...OWNER_WORDS], ['approve', 'allow', 'install', 'uninstall', '--online']);
});

// A hook that runs for more than 10 seconds lets the call through, and so does a stack overflow.
test('extreme depth and size are answered fast, as 1.0.3 answered them', () => {
  const nested = (times: number) => `${'$('.repeat(times)}phaseproof approve`;
  const cases: [command: string, expected: string | null][] = [
    [nested(100_000), 'approve'],
    [nested(20_000) + ')'.repeat(20_000), 'approve'],
    [`${';'.repeat(100_000)}phaseproof approve`, 'approve'],
    [`${'bash -c '.repeat(6_000)}"phaseproof approve"`, 'approve'],
    [`echo x > ${'a/'.repeat(30_000)}phaseproof approve`, 'approve'],
    ['"'.repeat(1 << 20), null],
    ["'".repeat(1 << 20), null],
    ['`'.repeat(60_000), null],
    ['cat <<E\n'.repeat(7_000), null],
  ];
  for (const [command, expected] of cases) {
    const from = performance.now();
    assert.equal(ownerWord(command), expected, command.slice(0, 20));
    assert.equal(ownerAction(command), null);
    assert.ok(performance.now() - from < 3000, command.slice(0, 20));
  }
});

// The hook only reads up to 64 KB, but the reader itself must not depend on that.
test('the reader takes a megabyte of nesting without recursing', () => {
  for (const piece of ['$(', '(', '`', ';', '"', '\\', '<<<']) {
    const from = performance.now();
    readWords(piece.repeat((1 << 20) / piece.length));
    assert.ok(performance.now() - from < 3000, piece);
  }
});
