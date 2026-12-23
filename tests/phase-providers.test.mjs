import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  BUILTIN,
  hostOf,
  isLocalHost,
  lastAsked,
  resolveProviders,
  reviewsOf,
  roundsUsed,
  sees,
  settingsHash,
  where,
} from './internals/phase/index.mjs';
import {
  allowProvider,
  appendLedger,
  assertWritable,
  bumpCount,
  gitAsked,
  gitCount,
  ledgerFile,
  readLedger,
  reasonOf,
  removeProvider,
} from './internals/phase/io/index.mjs';
import { resolveProgram } from './internals/lib/providers.mjs';
import { git } from './helpers.mjs';

const keys = (raw) => resolveProviders(raw).problems.map((problem) => problem.key);
const folder = () => mkdtempSync(join(tmpdir(), 'pp-providers-'));

test('the built in providers need no config, and take their limits', () => {
  const { providers, problems } = resolveProviders(undefined);
  assert.deepEqual(problems, []);
  assert.deepEqual(Object.keys(providers), Object.keys(BUILTIN));
  assert.equal(providers.codex.timeoutMs, 900_000);
});

test('a setting changes a built in one, and another kind replaces it', () => {
  const { providers } = resolveProviders({
    ollama: { maxChars: 5 },
    openai: { kind: 'command', command: ['x'] },
  });
  assert.equal(providers.ollama.maxChars, 5);
  assert.equal(providers.ollama.baseUrl, BUILTIN.ollama.baseUrl);
  assert.equal('baseUrl' in providers.openai, false);
});

test('every wrong setting is named, and that provider is left out', () => {
  assert.deepEqual(keys('x'), ['providers']);
  assert.deepEqual(keys({ a: 1 }), ['providers.a']);
  assert.deepEqual(keys({ a: { kind: 'grpc' } }), ['providers.a.kind']);
  const http = { kind: 'http', baseUrl: 'ftp://x', headers: { a: 1 }, maxChars: 0, more: 1 };
  assert.deepEqual(keys({ 'A b': http }), [
    'providers.A b',
    'providers.A b.more',
    'providers.A b.maxChars',
    'providers.A b.baseUrl',
    'providers.A b.keyEnv',
    'providers.A b.headers',
  ]);
  const secret = { kind: 'http', baseUrl: 'http://u:p@x', keyEnv: 'not a name' };
  assert.deepEqual(keys({ a: secret }), ['providers.a.baseUrl', 'providers.a.keyEnv']);
  assert.deepEqual(keys({ a: { kind: 'command', command: [], input: 'file', timeoutMs: 1.5 } }), [
    'providers.a.timeoutMs',
    'providers.a.command',
    'providers.a.input',
  ]);
  assert.deepEqual(keys({ a: { kind: 'command', command: ['x'], input: 'arg' } }), [
    'providers.a.command',
  ]);
  assert.equal('a' in resolveProviders({ a: { kind: 'grpc' } }).providers, false);
});

test('a provider is described by where it is and what it sees', () => {
  const { ollama, openai, codex } = resolveProviders(undefined).providers;
  assert.equal(where({ ...ollama, baseUrl: 'http://x/v1//' }), 'http://x/v1');
  assert.equal(where(codex).startsWith('codex exec'), true);
  assert.equal(hostOf(ollama), 'localhost:11434');
  assert.equal(hostOf(codex), 'codex');
  assert.equal(isLocalHost(openai), false);
  assert.match(sees(ollama), /this computer/);
  assert.match(sees(codex), /every file/);
});

test('the hash of settings does not depend on the order of their keys', () => {
  const a = { kind: 'command', command: ['x'] };
  assert.equal(settingsHash(a), settingsHash({ command: ['x'], kind: 'command' }));
});

test('a ledger is read back as a chain, and counts since the last reset', () => {
  const root = folder();
  const review = { type: 'review', phase: '01', kind: 'code', provider: 'first:a', settings: 's' };
  appendLedger(root, review);
  appendLedger(root, { type: 'reset', provider: 'a', phase: '01' });
  appendLedger(root, review);
  const { ok, entries, head } = readLedger(root);
  assert.equal(ok, true);
  assert.match(head, /^[0-9a-f]{64}$/);
  const key = { phase: '01', kind: 'code', provider: 'first:a' };
  assert.equal(reviewsOf(entries, key).length, 2);
  assert.equal(roundsUsed(entries, key), 1);
  assert.equal(lastAsked(entries, key, 's'), entries[2]);
  assert.equal(lastAsked(entries, key, 'other'), undefined);
});

test('a ledger changed outside phaseproof says which way, and takes nothing more', () => {
  const root = folder();
  appendLedger(root, { type: 'reset' });
  writeFileSync(ledgerFile(root), 'x\n');
  assert.match(readLedger(root).why, /line 1 cannot be read/);
  writeFileSync(ledgerFile(root), '{"prev":"no"}\n');
  assert.match(readLedger(root).why, /line 1 does not follow line 0/);
  writeFileSync(ledgerFile(root), '');
  assert.match(readLedger(root).why, /0 lines found, 1 expected/);
  assert.throws(() => appendLedger(root, {}), /changed outside phaseproof/);
});

test('round counts live in .git, and without one nothing is counted', () => {
  const key = { phase: '01', kind: 'code', provider: 'a' };
  const asked = { fingerprint: 'f', settings: 's' };
  const none = folder();
  assert.equal(bumpCount(none, key), true);
  assert.equal(gitCount(none, key), 0);
  const root = folder();
  git(root, 'init', '-q');
  bumpCount(root, key, asked);
  bumpCount(root, key);
  assert.equal(gitCount(root, key), 2);
  assert.equal(gitAsked(root, key, asked), true);
  assert.equal(gitAsked(root, key, { ...asked, fingerprint: 'g' }), false);
});

test('a place that cannot be written stops the send, saying why', () => {
  const root = folder();
  assert.doesNotThrow(() => assertWritable(root));
  mkdirSync(ledgerFile(root), { recursive: true });
  assert.throws(() => assertWritable(root), /is a folder where a file should be, so nothing/);
  const file = join(folder(), 'f');
  writeFileSync(file, '');
  assert.throws(() => assertWritable(folder(), [join(file, 'x')]), /nothing was sent/);
});

test('a system error is put in words', () => {
  assert.equal(reasonOf({ code: 'EACCES' }), 'is read-only for this user');
  assert.equal(reasonOf({ code: 'EIO' }), 'cannot be used (EIO)');
  assert.equal(reasonOf({ message: 'odd' }), 'cannot be used (odd)');
});

test('a provider that was never allowed cannot be removed', () => {
  assert.throws(() => removeProvider(folder(), 'a'), /a is not allowed/);
});

test('a program is found on PATH by its bare name, or from the project', () => {
  const root = folder();
  writeFileSync(join(root, 'tool'), '', { mode: 0o755 });
  assert.equal(resolveProgram(root, './tool', {}), join(root, 'tool'));
  assert.equal(resolveProgram(root, 'tool', { PATH: root }), join(root, 'tool'));
  assert.equal(resolveProgram(root, 'tool', { PATH: '' }), null);
});

test('a reset of another phase or another provider leaves the count as it is', () => {
  const root = folder();
  const key = { phase: '01', kind: 'code', provider: 'a' };
  appendLedger(root, { type: 'review', ...key, settings: 's' });
  appendLedger(root, { type: 'reset', provider: 'a', phase: '02' });
  appendLedger(root, { type: 'reset', provider: 'b', phase: '01' });
  assert.equal(roundsUsed(readLedger(root).entries, key), 1);
});

test('a name that every object has cannot be allowed, and writes nothing', () => {
  for (const name of ['constructor', 'toString', 'valueOf']) {
    const root = folder();
    mkdirSync(join(root, '.phaseproof'));
    writeFileSync(join(root, '.phaseproof/state.json'), '{"phase":"01"}');
    assert.throws(() => allowProvider(root, name, {}), /not the settings of a provider/);
    assert.deepEqual(readdirSync(join(root, '.phaseproof')), ['state.json']);
    // A damaged record of reviews is not set aside for it either.
    mkdirSync(dirname(ledgerFile(root)), { recursive: true });
    writeFileSync(ledgerFile(root), 'x\n');
    assert.throws(() => allowProvider(root, name, {}), /not the settings of a provider/);
    assert.equal(existsSync(ledgerFile(root)), true);
  }
});
