// What every tool's hook promises: phaseproof's own breakage never blocks or crashes a session.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fieldsOf, fileAt, parseMessage } from '../src/hosts/call';
import { CLOSED_WORDS } from '../src/hosts/closed-words';
import { HOSTS, hostArg } from '../src/hosts';
import { closedReason, judge } from '../src/hosts/io/judge';
import { decide } from './gate-calls';
import { neutral, parseArgs, say } from '../src/hosts/neutral';
import { ALLOWED, allowWhenBroken, SILENT, silentWhenBroken } from '../src/hosts/promise';
import { reasonFor, sentence } from '../src/hosts/wording';
import { run } from '../src/cli/io/pre-tool';
import { benchOf } from './bench';
import { initSim, simInit } from './sim-calls';
import { approvedProject, cli, put, tempProject } from './helpers';
import type { Refusal, RefusalFacts } from '../src/gate/refusal';
import { reasonOf } from './guards';

const NAMES = ['claude', 'codex', 'copilot', 'gemini', 'antigravity'] as const;
type Name = (typeof NAMES)[number];

// A write of src/a.js as each tool sends it.
const writeBy = (host: Name, root: string) => {
  const path = join(root, 'src/a.js');
  const messages = {
    claude: { cwd: root, tool_name: 'Write', tool_input: { file_path: path } },
    codex: {
      cwd: root,
      tool_name: 'apply_patch',
      tool_input: { command: '*** Begin Patch\n*** Add File: src/a.js\n+x\n*** End Patch' },
    },
    copilot: { cwd: root, toolName: 'create', toolArgs: { path } },
    gemini: { cwd: root, tool_name: 'write_file', tool_input: { file_path: path } },
    antigravity: { cwd: root, toolCall: { name: 'write_file', args: { Path: path } } },
  };
  return JSON.stringify(messages[host]);
};

const unharmed = (host: Name) => HOSTS[host].answer(null);

const project = (t: TestContext) => {
  const root = tempProject(t);
  cli(root, 'init');
  return root;
};

test('a broken config neither crashes the hook nor opens the gate', (t) => {
  const root = project(t);
  put(root, '.phaseproof/config.json', '{ not json');
  for (const host of NAMES) {
    assert.match(
      JSON.stringify(run(writeBy(host, root), root, host)),
      /phase 01 is not approved/,
      host,
    );
  }
});

test('a missing folder gets the answer of a project phaseproof does not watch', (t) => {
  const root = project(t);
  rmSync(root, { recursive: true, force: true });
  for (const host of NAMES)
    assert.deepEqual(run(writeBy(host, root), root, host), unharmed(host), host);
});

test('unreadable input answers nothing, with exit code 0', () => {
  for (const host of [...NAMES, 'toString', '__proto__', 'nobody']) {
    for (const raw of [
      '',
      'not json',
      'null',
      '{"cwd":5,"tool_name":"apply_patch","tool_input":null}',
    ]) {
      const answered = run(raw, '/nowhere', host);
      assert.equal(answered.code, 0, `${host} ${raw}`);
      assert.ok(answered.text === '' || answered.text === '{"decision":"allow"}', `${host} ${raw}`);
    }
  }
  assert.deepEqual(run('not json', '/nowhere', 'antigravity'), SILENT);
});

test('an exception inside the gate lets the call through', () => {
  const thrown = () => {
    throw new RangeError('Maximum call stack size exceeded');
  };
  assert.deepEqual(allowWhenBroken(thrown), ALLOWED);
  const denied = { allow: false, reason: 'r' };
  assert.equal(
    allowWhenBroken(() => denied),
    denied,
  );
  assert.deepEqual(silentWhenBroken(thrown), { text: '', code: 0, err: '' });
  const answered = { text: 'x', code: 2 };
  assert.equal(
    silentWhenBroken(() => answered),
    answered,
  );
});

// A provider whose kind is "toString" crashes the check of the settings (see progress.md). Comparing
// the signed settings with these runs that check: a real exception from inside the gate.
test('a gate that throws lets the call through on every tool', (t) => {
  const root = approvedProject(t);
  const config = {
    providers: { x: { kind: 'command' } },
    roles: { 'code-reviewer': [{ provider: 'x', model: 'm' }] },
  };
  put(root, '.phaseproof/config.json', JSON.stringify(config));
  assert.equal(judge({ root, write: ['src/a.js'] }).allow, false);
  // No file is known to break the judge any more, so it is broken from the outside.
  t.mock.method(Object, 'hasOwn', () => {
    throw new TypeError('broken');
  });
  assert.throws(() => judge({ root, write: ['src/a.js'] }), TypeError);
  // As 1.0.3 answers. Codex's after-shell record asks why code is closed, which throws again, so
  // only the outer promise answers it.
  const expected = {
    claude: { text: '', code: 0 },
    codex: SILENT,
    copilot: SILENT,
    gemini: SILENT,
    antigravity: { text: '{"decision":"allow"}', code: 0, err: '' },
  };
  for (const host of NAMES)
    assert.deepEqual(run(writeBy(host, root), root, host), expected[host], host);
});

test('a message without fields is told apart from no message', () => {
  assert.deepEqual(fieldsOf([1]), {});
  assert.deepEqual(fieldsOf({ a: 1 }), { a: 1 });
  assert.throws(() => fieldsOf(null), TypeError);
  assert.throws(() => fieldsOf(undefined), TypeError);
  assert.deepEqual(parseMessage('5'), { input: 5, fields: {} });
  assert.throws(() => parseMessage('{'), SyntaxError);
});

test('a relative path needs a folder, a full one does not', () => {
  assert.equal(fileAt('/p', 'a'), resolve('/p', 'a'));
  assert.equal(fileAt(undefined, 'a'), resolve('a'));
  assert.equal(fileAt(5, '/p/a'), resolve('/p/a'));
  assert.throws(() => fileAt(5, 'a'), TypeError);
});

test('arguments are an object, a JSON string or the text itself', () => {
  assert.deepEqual(parseArgs({ a: 1 }), { args: { a: 1 }, text: null });
  assert.deepEqual(parseArgs('{"a":1}'), { args: { a: 1 }, text: null });
  assert.deepEqual(parseArgs('[1]'), { args: {}, text: null });
  assert.deepEqual(parseArgs('*** patch'), { args: {}, text: '*** patch' });
  assert.deepEqual(parseArgs(7), { args: {}, text: null });
  assert.deepEqual(say('a'), { text: 'a', code: 0, err: '' });
});

test('one reader serves the tools with a path or a patch per call', () => {
  const tools = {
    files: ['w'],
    patches: ['p'],
    careful: ['c'],
    shells: ['s'],
    paths: ['path'],
    commands: ['cmd'],
  };
  const read = (toolName: unknown, rawArgs: unknown) =>
    fieldsOf(neutral({ cwd: '/r' }, { toolName, rawArgs }, tools));
  assert.equal(read('s', { cmd: ['', 'ls'] })['command'], 'ls');
  assert.equal(read('x', {})['tool'], null);
  assert.deepEqual(read('w', { path: 'a', other: {} })['paths'], [resolve('/r', 'a')]);
  assert.equal(read('w', {})['unreadable'], true);
  assert.equal(read('c', { path: 'a', other: {} })['unreadable'], true);
  assert.equal(read('p', '*** Add File: a')['unreadable'], false);
  assert.equal(
    read('p', { path: 'a', patch: '*** Begin Patch\n*** End Patch' })['unreadable'],
    true,
  );
  assert.equal(read('p', { patch: ['*** Add File: a'] })['unreadable'], true);
  assert.equal(read(5, {})['tool'], null);
});

test('the host named on the command line, Claude Code when none is', () => {
  assert.equal(hostArg([]), 'claude');
  assert.equal(hostArg(['--host', 'codex']), 'codex');
  assert.equal(hostArg(['--host']), undefined);
});

test('every refusal has words, and only Claude Code is told of its skills', () => {
  const refusal: Refusal<'not-approved'> = { kind: 'not-approved', facts: { phase: '03' } };
  assert.match(sentence(refusal), /\/phaseproof:approve 03/);
  assert.match(reasonFor(refusal, 'claude'), /^phaseproof: phase 03 .*\/phaseproof:approve 03\.$/);
  assert.match(reasonFor(refusal, 'gemini'), /runs phaseproof approve 03\.$/);
  const unreadable: Refusal<'unreadable'> = { kind: 'unreadable', facts: { tool: 'create' } };
  assert.match(reasonFor(unreadable, 'copilot'), /this create call/);
  assert.match(reasonFor(unreadable, 'codex'), /apply_patch form/);
  const owner: Refusal<'owner-command'> = { kind: 'owner-command', facts: { action: 'approve' } };
  assert.match(sentence(owner, 'codex'), /`phaseproof approve` in their own terminal/);
  assert.match(sentence(owner, 'claude'), /run \/phaseproof:approve\./);
});

test('the words for a changed scope name what changed', () => {
  const facts: RefusalFacts['scope-changed'] = {
    phase: '02',
    isQuick: true,
    lockedTests: [],
    simFiles: [],
  };
  const words = (more: Partial<typeof facts>) =>
    CLOSED_WORDS['scope-changed']({ ...facts, ...more });
  assert.match(words({}), /^phase 02 scope changed.*--quick again/);
  assert.match(words({ lockedTests: ['a', 'b'] }), /^locked test a, b changed/);
  assert.match(
    words({ simFiles: ['1', '2', '3', '4', '5', '6', '7'] }),
    /^1, 2, 3, 4, 5 and 2 more under sim\//,
  );
  assert.match(words({ isQuick: false }), /Get the docs reviewed again/);
});

test('judge and closedReason answer in words, and the old decide call still does', (t) => {
  const root = project(t);
  const denied = judge({ root, write: ['src/a.js'] });
  assert.equal(reasonOf(denied), `phaseproof: ${closedReason(root)}`);
  assert.deepEqual(judge({ root, command: 'ls' }), ALLOWED);
  assert.equal(
    decide({ root, toolName: 'Edit', toolInput: { file_path: 'src/a.js' } }).allow,
    false,
  );
  assert.equal(
    decide({ root, toolName: 'NotebookEdit', toolInput: { notebook_path: 'a.ipynb' } }).allow,
    false,
  );
  assert.deepEqual(decide({ root, toolName: 'Read', toolInput: {} }), ALLOWED);
  assert.deepEqual(decide({ root, toolName: 'Write' }), ALLOWED);
  assert.equal(
    decide({ root, toolName: 'Bash', toolInput: { command: 'phaseproof allow x' } }).allow,
    false,
  );
});

test('sim init answers the reason as data, and words it for the old call', (t) => {
  const root = project(t);
  const reason: Refusal<'not-approved'> = { kind: 'not-approved', facts: { phase: '01' } };
  assert.deepEqual(initSim(benchOf(), root, [], assert.fail), reason);
  assert.throws(() => simInit(benchOf(), root, [], assert.fail), { message: sentence(reason) });
});
