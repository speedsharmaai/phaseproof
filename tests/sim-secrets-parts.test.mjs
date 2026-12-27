// The env reader and the secret collector, one function at a time.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as s from './internals/sim/secrets.mjs';

test('one value is read every way another reader might mean it', () => {
  assert.equal(s.unescaped('a\\nb\\tc\\q'), 'a\nb\tcq');
  assert.equal(s.beforeNext('value ; export '), 'value');
  assert.equal(s.beforeNext(`x${' '.repeat(100)}&& `), 'x');
  assert.equal(s.beforeNext(' ; | '), '');
  assert.equal(s.closing('a\\"b" c', '"'), 4);
  assert.equal(s.closing('open', '"'), -1);
  assert.deepEqual([...s.readings('abc;def # note', [])], ['abc;def', 'abc;def # note', 'abc']);
  assert.deepEqual([...s.readings('"one', ['two" # n'])].slice(0, 2), ['one\ntwo', 'one\ntwo']);
  assert.deepEqual([...s.readings("'never ends", [])], ['never ends', "'never ends"]);
});

test('a line knows its quotes, its comment and where assignments may begin', () => {
  const line = s.readLine('A="x # y" B=2 # C=3');
  assert.deepEqual(line.pairs, [[2, 8]]);
  assert.equal(s.commentAt(line), 13);
  assert.deepEqual(s.readLine("'a\\' # c").pairs, [[0, 3]], 'a backslash escapes nothing in single quotes');
  assert.deepEqual([...s.nextStarts(line)], [10]);
  assert.equal(s.opensUnclosed(s.readLine("say it's"), { from: 0, to: 8 }), false);
  assert.equal(s.opensUnclosed(s.readLine('say "hi'), { from: 0, to: 7 }), true);
  assert.equal(s.nextStarts(s.readLine('a=1 '.repeat(80))).length, s.MAX_PER_LINE);
});

test('assignments are read over shell forms, several lines and CRLF', () => {
  const found = s.parseEnv('export A=1\r\nB="two\r\nlines"\r\n# C=3\r\n');
  assert.ok(found.some(([name, value]) => name === 'A' && value === '1'));
  assert.ok(found.some(([name, value]) => name === 'B' && value === 'two\nlines'));
  assert.ok(!found.some(([name]) => name === 'C'));
  const told = [];
  s.parseEnv('A=1 '.repeat(80), { crowded: () => told.push('crowded') });
  assert.ok(told.length > 0);
});

test('defaults are put into a value, nested ones too', () => {
  const seen = [];
  const out = s.withDefaults('p=${A:-x${B:-y}}', () => {}, (name, fallback) => seen.push([name, fallback]));
  assert.ok(seen.some(([name, fallback]) => name === 'B' && fallback === 'y'));
  assert.ok(seen.some(([name]) => name === 'A'));
  assert.ok([out].flat().join(' ').includes('p=xy'));
});

test('a value the shell would not take as written is named', () => {
  assert.equal(s.unclear('plain'), false);
  assert.equal(s.unclear('a$(cmd)b'), true);
  assert.equal(s.unclear('"a\\"b"'), false, 'an escaped quote closes nothing');
});

test('references are filled from the same file and never without end', () => {
  const known = new Map([['A', 'aaaa'], ['LOOP', '${LOOP}${LOOP}']]);
  assert.equal(s.fillReferences('$A-${A}-${MISSING:-dflt}', known), 'aaaa-aaaa-dflt');
  assert.ok(s.fillReferences('${LOOP}', known).length <= 16 * 1024);
});

test('a file gives its values and the key-like pieces of its lines', () => {
  const values = s.readEnv('API_KEY=abc123def456\nrun --password hunter2hunter2\n');
  assert.ok(values.includes('abc123def456'));
  assert.ok(values.includes('hunter2hunter2'));
});

test('secrets inside a longer line are found by their names', () => {
  assert.ok(s.secretParts('host=db password=p%40ssword1 port=1').includes('p@ssword1'));
  assert.ok(s.secretParts('{"apiKey":"k3yk3yk3y","keys":["l1stvalue9"]}').includes('k3yk3yk3y'));
  assert.ok(s.secretParts('{"keys":["l1stvalue9"]}').includes('l1stvalue9'));
  assert.ok(s.secretParts('cli --token t0kent0ken1').includes('t0kent0ken1'));
  assert.deepEqual([...s.secretParts('author=somebody1234')], []);
  const crowd = Array.from({ length: 53 }, (_, i) => `token=value${i}`).join('&');
  const told = [];
  const read = s.secretParts(crowd, () => told.push(1));
  assert.deepEqual([read.includes('value49'), read.includes('value50'), told.length], [true, false, 3]);
  assert.deepEqual([...s.urlPasswords('x://u:a%40b@h and x://u:%zz@h')], ['a%40b', 'a@b', '%zz', '%zz']);
});

test('what is added for one value: itself, its key lines and the password in its URL', () => {
  assert.deepEqual([...s.hideable('short')], []);
  assert.deepEqual([...s.hideable(12345678901)], []);
  const url = s.hideable('postgres://me:p%40ssw0rd123@host/db');
  assert.ok(url.includes('p@ssw0rd123') && url.includes('p%40ssw0rd123'));
  // A space keeps the text search off it, so only the URL parser finds this one.
  assert.ok(s.hideable('postgres://me:pass word123@host/db').includes('pass word123'));
  assert.ok(s.linesOf('-----BEGIN KEY-----\\nabcdefgh12345\\n-----END KEY-----').includes('abcdefgh12345'));
  assert.deepEqual([...s.linesOf('C:\\new\\temp\\folder')], []);
  const headers = s.headerValues({ a: [{ headers: { Authorization: 'Bearer abc.def.123', Cookie: 's=sessionvalue', Accept: 'no' } }] });
  assert.ok(headers.includes('abc.def.123') && headers.includes('sessionvalue'));
  assert.ok(!headers.includes('no'));
});

const project = (files) => {
  const root = mkdtempSync(join(tmpdir(), 'pp-secrets-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
};

test('env files are listed nearest first, without dependencies, and at most a fixed number', () => {
  const many = Object.fromEntries(Array.from({ length: s.MAX_ENV_FILES + 3 }, (_, i) => [`m/f${String(i).padStart(3, '0')}.env`, '']));
  const root = project({ ...many, 'a.env': '', 'node_modules/n.env': '', 'readme.md': '' });
  try {
    const { files, skipped, unreadable, unsearched } = s.envFiles(root);
    assert.equal(files.length, s.MAX_ENV_FILES);
    assert.ok(files.includes('a.env') && !files.some((f) => f.includes('node_modules')));
    assert.equal(skipped.length, 4);
    assert.deepEqual([unreadable, unsearched], [[], 0]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the collector reads "redact", env files and secret headers, and names what it could not', () => {
  const root = project({ 'a.env': 'API_KEY=fromfile123456\n', 'big.env': 'x'.repeat(300 * 1024), 'dir.env/x': '' });
  try {
    const manifest = { redact: ['listed-value-1', 'ab'] };
    const scenarios = [{ steps: [{ headers: { 'x-api-key': 'fromheader1234' } }] }];
    const got = s.collectSecrets(root, { manifest, scenarios });
    assert.equal(got.secrets[0], 'listed-value-1');
    for (const value of ['fromfile123456', 'fromheader1234']) assert.ok(got.secrets.includes(value), value);
    assert.deepEqual([got.short, got.dropped, got.unsearched], [1, 0, 0]);
    assert.deepEqual(got.unread, ['big.env']);
    assert.throws(() => s.collectSecrets(root, { manifest: { redact: 'one' } }), TypeError);
    assert.throws(() => s.collectSecrets(root, { manifest: { redact: [null] } }), TypeError);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
