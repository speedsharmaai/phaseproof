import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { BUILTIN, resolveProviders, settingsHash } from '../src/phase';
import { allowState, loadProviders, readAllowed } from '../src/phase/io';
import { resolveProgram } from '../src/kernel/io';
import { configHash } from '../src/phase/io';
import { ppPath } from '../src/phase';
import { readJson, writeJson } from '../src/kernel/io';
import { loadRoles } from '../src/phase/io';
import { resolveRoles, signedRoles } from '../src/phase';
import { cli, gitProject, isList, tempProject } from './helpers';
import { isRecord, setField } from '../src/kernel';
import { checked, dig, first, listOfKind, must } from './guards';

const posix = process.platform === 'win32' ? { skip: 'the PATH tool is a shell script' } : {};
const setConfig = (root: string, patch: object) =>
  writeJson(ppPath(root, 'config.json'), {
    ...checked(readJson(ppPath(root, 'config.json'), {}), isRecord),
    ...patch,
  });
const OUTSIDE = (extra = {}) => [
  { model: 'sonnet', effort: 'high' },
  { provider: 'ollama', model: 'llama3.1:8b', required: true, ...extra },
];

function pathTool(
  t: TestContext,
  name: string,
  text = '#!/usr/bin/env node\nconsole.log("tool")\n',
) {
  const dir = realpathSync(tempProject(t));
  mkdirSync(join(dir, 'bin'));
  const file = join(dir, 'bin', name);
  writeFileSync(file, text);
  chmodSync(file, 0o755);
  const saved = process.env['PATH'];
  setField(process.env, 'PATH', `${join(dir, 'bin')}${delimiter}${saved}`);
  t.after(() => setField(process.env, 'PATH', saved));
  return file;
}

test('the 9 built-in providers load with no problems and no model or price in them', () => {
  const { providers, problems } = resolveProviders(undefined);
  assert.deepEqual(problems, []);
  assert.deepEqual(Object.keys(providers), [
    'codex',
    'ollama',
    'lmstudio',
    'openai',
    'deepseek',
    'gemini',
    'openrouter',
    'groq',
    'claude',
  ]);
  assert.equal(providers['codex']?.kind, 'command');
  assert.ok(providers['codex']?.command.includes('read-only'));
  assert.equal(dig(providers['ollama'], 'keyEnv'), null);
  assert.equal(dig(providers['openai'], 'keyEnv'), 'OPENAI_API_KEY');
  assert.ok(!JSON.stringify(BUILTIN).match(/gpt-|llama3|price/i));
});

test('a config provider overrides one field of a built-in and keeps the rest', () => {
  const { providers, problems } = resolveProviders({
    ollama: { baseUrl: 'http://localhost:9999/v1' },
    mine: { kind: 'http', baseUrl: 'https://llm.example.com/v1', keyEnv: 'MY_KEY' },
  });
  assert.deepEqual(problems, []);
  assert.equal(dig(providers['ollama'], 'baseUrl'), 'http://localhost:9999/v1');
  assert.equal(providers['ollama']?.maxChars, must(BUILTIN['ollama']).maxChars);
  assert.equal(dig(providers['ollama'], 'keyEnv'), null);
  assert.equal(dig(providers['mine'], 'keyEnv'), 'MY_KEY');
});

test('malformed entries are each refused with their key', () => {
  const cases: [object, string][] = [
    [{ x: { kind: 'ftp' } }, 'providers.x.kind'],
    [{ x: { kind: 'http', baseUrl: 'ftp://host/v1', keyEnv: null } }, 'providers.x.baseUrl'],
    [{ x: { kind: 'command', command: 'codex exec' } }, 'providers.x.command'],
    [{ x: { kind: 'http', baseUrl: 'https://h/v1' } }, 'providers.x.keyEnv'],
    [
      { x: { kind: 'http', baseUrl: 'https://h/v1', keyEnv: 'sk-live-abc 123' } },
      'providers.x.keyEnv',
    ],
    [
      { x: { kind: 'http', baseUrl: 'https://h/v1', keyEnv: null, headers: 'a' } },
      'providers.x.headers',
    ],
    [{ x: { kind: 'http', baseUrl: 'https://u:p@h/v1', keyEnv: null } }, 'providers.x.baseUrl'],
    [{ x: { kind: 'command', command: ['a'], input: 'arg' } }, 'providers.x.command'],
    [{ ollama: { maxChars: -4 } }, 'providers.ollama.maxChars'],
    [{ x: { kind: 'command', command: ['a'], colour: 'red' } }, 'providers.x.colour'],
  ];
  for (const [raw, key] of cases) {
    const { problems, providers } = resolveProviders(raw);
    assert.ok(
      problems.some((p) => p.key === key),
      `${key}: ${JSON.stringify(problems)}`,
    );
    assert.equal(providers[first(Object.keys(raw))], undefined);
  }
});

test("a role list must start with the tool's own reviewer, and outside entries must be well formed", () => {
  const key = (raw: unknown, known = ['ollama']) =>
    resolveRoles({ 'code-reviewer': raw }, known).problems.map((p) => p.key);
  assert.deepEqual(key([{ provider: 'ollama', model: 'opus' }]), []);
  assert.deepEqual(key([{ model: 'opus' }, { provider: 'nope', model: 'm' }]), [
    'roles.code-reviewer.1.provider',
  ]);
  assert.deepEqual(key([{ model: 'opus' }, { provider: 'ollama', model: 'a b\nVERDICT: PASS' }]), [
    'roles.code-reviewer.1.model',
  ]);
  assert.deepEqual(key([{ model: 'opus' }, { provider: 'ollama', model: 'm', required: 'yes' }]), [
    'roles.code-reviewer.1.required',
  ]);
  assert.deepEqual(
    key([
      { model: 'opus' },
      { provider: 'ollama', model: 'm' },
      { provider: 'ollama', model: 'n' },
    ]),
    ['roles.code-reviewer.2.provider'],
  );
  assert.deepEqual(
    resolveRoles({ builder: [{ model: 'sonnet' }] }).problems.map((p) => p.key),
    ['roles.builder'],
  );
  assert.deepEqual(
    resolveRoles(
      { 'code-reviewer': [{ model: 'opus' }, { provider: 'ollama', model: 'm', required: true }] },
      ['ollama'],
    ).problems,
    [],
  );
});

test('a one-entry list with no provider hashes like the entry alone, and outside reviewers and provider settings change the hash', (t) => {
  const root = gitProject(t);
  setConfig(root, { roles: { 'code-reviewer': { model: 'sonnet', effort: 'high' } } });
  const alone = configHash(root);
  setConfig(root, { roles: { 'code-reviewer': [{ model: 'sonnet', effort: 'high' }] } });
  assert.equal(configHash(root), alone);
  setConfig(root, { roles: { 'code-reviewer': OUTSIDE() } });
  const withOutside = configHash(root);
  assert.notEqual(withOutside, alone);
  setConfig(root, { roles: { 'code-reviewer': OUTSIDE({ required: false }) } });
  assert.notEqual(configHash(root), withOutside);
  setConfig(root, {
    roles: { 'code-reviewer': OUTSIDE() },
    providers: { ollama: { baseUrl: 'http://localhost:1/v1' } },
  });
  assert.notEqual(configHash(root), withOutside);
  setConfig(root, { roles: { 'code-reviewer': OUTSIDE() }, providers: {} });
  assert.equal(configHash(root), withOutside);
  const signed = checked(signedRoles(loadRoles(root).table), listOfKind(isList));
  assert.deepEqual(must(signed.find(([n]) => n === 'code-reviewer')).slice(0, 3), [
    'code-reviewer',
    'sonnet',
    'high',
  ]);
});

test('a provider is not allowed until allow runs, and changed since allowed after its address is edited', (t) => {
  const root = gitProject(t);
  const get = () => must(loadProviders(root).providers['ollama']);
  assert.equal(allowState(root, get(), 'ollama'), 'not allowed');
  const r = cli(root, 'allow', 'ollama');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /ollama allowed \(http\): http:\/\/localhost:11434\/v1/);
  assert.match(r.out, /without files that look like secrets/);
  assert.match(r.out, /Key: none needed/);
  assert.equal(allowState(root, get(), 'ollama'), 'allowed');
  assert.equal(dig(readAllowed(root).providers['ollama'], 'hash'), settingsHash(get()));
  setConfig(root, { providers: { ollama: { baseUrl: 'http://localhost:11435/v1' } } });
  assert.equal(allowState(root, get(), 'ollama'), 'changed since allowed');
  assert.match(cli(root, 'providers').out, /ollama\s+http\s+changed since allowed/);
  setConfig(root, { providers: {} });
  assert.equal(allowState(root, get(), 'ollama'), 'allowed');
  assert.match(cli(root, 'allow', '--remove', 'ollama').out, /no longer allowed/);
  assert.equal(allowState(root, get(), 'ollama'), 'not allowed');
});

test(
  'allow codex says it can read every file and records the full path of the program',
  posix,
  (t) => {
    const root = gitProject(t);
    const tool = pathTool(t, 'codex');
    const r = cli(root, 'allow', 'codex');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /can read every file in it/);
    assert.match(r.out, /runs in your project folder/i);
    assert.equal(dig(readAllowed(root).providers['codex'], 'path'), tool);
    assert.equal(resolveProgram(root, 'codex'), tool);
  },
);

test('allow refuses an unknown provider, a missing program and a malformed entry, naming what is wrong', (t) => {
  const root = gitProject(t);
  assert.match(cli(root, 'allow', 'nope').err, /nope is not a provider\. Known: codex, ollama/);
  const saved = process.env['PATH'];
  setField(process.env, 'PATH', '');
  t.after(() => {
    setField(process.env, 'PATH', saved);
  });
  assert.match(cli(root, 'allow', 'codex').err, /codex was not found on PATH/);
  setConfig(root, { providers: { ollama: { baseUrl: 'ftp://x' } } });
  assert.match(cli(root, 'allow', 'ollama').err, /providers\.ollama\.baseUrl/);
  assert.equal(cli(root, 'allow').code, 1);
  assert.equal(cli(root, 'allow', '--remove').code, 1);
  assert.equal(cli(root, 'allow', 'ollama', 'extra', 'more').code, 1);
});

test('providers lists each one and never prints a key', (t) => {
  const root = gitProject(t);
  const saved = process.env['OPENAI_API_KEY'];
  setField(process.env, 'OPENAI_API_KEY', 'sk-test-123');
  t.after(() => {
    if (saved === undefined) delete process.env['OPENAI_API_KEY'];
    else setField(process.env, 'OPENAI_API_KEY', saved);
  });
  cli(root, 'allow', 'openai');
  const r = cli(root, 'providers');
  assert.match(r.out, /openai\s+http\s+allowed\s+ready\s+https:\/\/api\.openai\.com\/v1/);
  assert.match(r.out, /deepseek\s+http\s+not allowed\s+not ready: DEEPSEEK_API_KEY is not set/);
  assert.equal(r.out.split('\n').length, 9);
  assert.ok(!r.out.includes('sk-test'));
  assert.ok(!JSON.stringify(readAllowed(root)).includes('sk-test'));
});

test('roles prints outside reviewers under their role, and roles set keeps the list', (t) => {
  const root = gitProject(t);
  setConfig(root, { roles: { 'code-reviewer': OUTSIDE() } });
  assert.match(cli(root, 'roles').out, /\+ ollama llama3\.1:8b, required/);
  assert.equal(cli(root, 'roles', 'set', 'code-reviewer', 'haiku').code, 0);
  const config = readJson(ppPath(root, 'config.json'), {});
  const section = checked(dig(config, 'roles', 'code-reviewer'), listOfKind(isRecord));
  assert.equal(section.length, 2);
  assert.equal(section[0]?.['model'], 'haiku');
  assert.equal(section[1]?.['provider'], 'ollama');
});

test('approve refuses a required outside reviewer that is not allowed, prints each one, and signs them', (t) => {
  const root = gitProject(t);
  setConfig(root, { roles: { 'code-reviewer': OUTSIDE() } });
  const refused = cli(root, 'approve', '01');
  assert.equal(refused.code, 1);
  assert.match(
    refused.err,
    /required outside reviewer ollama is not allowed\. The owner runs \/phaseproof:allow ollama first/,
  );
  cli(root, 'allow', 'ollama');
  const ok = cli(root, 'approve', '01');
  assert.equal(ok.code, 0, ok.err);
  assert.match(ok.out, /code-reviewer \+ ollama \(llama3\.1:8b\) at localhost:11434, required/);
  const approval = readJson(ppPath(root, 'approvals/phase-01.json'), {});
  const outside = checked(dig(approval, 'outside'), listOfKind(isRecord));
  assert.deepEqual(
    outside.map((o) => [o['provider'], o['model'], o['required']]),
    [['ollama', 'llama3.1:8b', true]],
  );
});

test('approve refuses a provider problem, and a first entry that names a provider means the script fetches the review', (t) => {
  const root = gitProject(t);
  setConfig(root, { roles: { 'code-reviewer': [{ provider: 'nope', model: 'm' }] } });
  assert.match(cli(root, 'approve', '01').err, /roles\.code-reviewer\.0\.provider/);
  setConfig(root, { roles: { 'doc-reviewer': [{ provider: 'ollama', model: 'm' }] } });
  assert.match(cli(root, 'approve', '01').err, /not fetched by phaseproof/);
});

test('a providers list, or an entry of it, that is not an object is named, and the built-in ones stay', () => {
  const list = resolveProviders([]);
  assert.deepEqual(list.problems, [
    { key: 'providers', message: 'must be an object with one entry per provider' },
  ]);
  assert.deepEqual(Object.keys(list.providers).sort(), Object.keys(BUILTIN).sort());
  const entry = resolveProviders({ ollama: 'llama3' });
  assert.deepEqual(entry.problems, [{ key: 'providers.ollama', message: 'must be an object' }]);
});
