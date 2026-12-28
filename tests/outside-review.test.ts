import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, join } from 'node:path';
import { respond } from '../src/cli/io/pre-tool';
import { allowFile, ledgerFile, readLedger } from '../src/phase/io';
import { ppPath } from '../src/phase';
import { readJson, writeJson } from '../src/kernel/io';
import {
  cli,
  cliAsync,
  commitAll,
  FAIL,
  fakeTool,
  git,
  gitProject,
  isGone,
  parsed,
  PASS,
  put,
  readAll,
  replyServer,
  tempProject,
  range,
} from './helpers';
import { isRecord, setField, textValue } from '../src/kernel';
import { checked, first, listOfKind, must, dig } from './guards';

const posix = process.platform === 'win32' ? { skip: 'uses a shell script as the tool' } : {};
const roles = (required: boolean, model = 'llama3.1:8b') => ({
  'code-reviewer': [
    { model: 'sonnet', effort: 'high' },
    { provider: 'ollama', model, required },
  ],
});
const reviewPath = (root: string, name = 'phase-01-code.ollama.md') =>
  join(root, '.phaseproof/reviews', name);
// Every call writes text the file has not held before.
const edits: string[] = [];
const edit = (root: string) => put(root, 'src/app.js', `export const a = ${edits.push(root)};\n`);
const setConfig = (root: string, patch: object) =>
  writeJson(ppPath(root, 'config.json'), {
    ...checked(readJson(ppPath(root, 'config.json'), {}), isRecord),
    ...patch,
  });

type Built = {
  readonly required?: boolean;
  readonly providers?: object;
  readonly config?: object;
  readonly model?: string;
};
async function built(t: TestContext, wanted: Built = {}) {
  const { required = true, providers = {}, config = {}, model } = wanted;
  const server = await replyServer(t);
  const root = gitProject(t, {
    roles: roles(required, model),
    providers: { ollama: { baseUrl: server.url, timeoutMs: 5000, ...providers } },
    ...config,
  });
  assert.equal(cli(root, 'allow', 'ollama').code, 0);
  const a = cli(root, 'approve', '01');
  assert.equal(a.code, 0, a.err);
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  edit(root);
  return { root, server };
}
const review = (root: string, ...args: string[]) => cliAsync(root, 'review', ...args);
const contentOf = (body: Readonly<Record<string, unknown>>) =>
  textValue(first(checked(body['messages'], listOfKind(isRecord)))['content']);

test('a provider that is in the config but not allowed receives no request', async (t) => {
  const server = await replyServer(t);
  const root = gitProject(t, {
    roles: roles(false),
    providers: { ollama: { baseUrl: server.url } },
  });
  assert.equal(cli(root, 'approve', '01').code, 0);
  edit(root);
  const r = await review(root, 'code');
  assert.equal(r.code, 1);
  assert.match(r.err, /ollama is not allowed\. The owner runs: \/phaseproof:allow ollama/);
  assert.equal(server.requests.length, 0);
  assert.equal(existsSync(reviewPath(root)), false);
});

test('a PASS reply and a FAIL reply are each saved unchanged, after a line the script adds', async (t) => {
  const { root, server } = await built(t);
  server.replies.push({ status: 200, body: { choices: [{ message: { content: FAIL } }] } });
  const first = await review(root, 'code');
  assert.equal(first.code, 0, first.err);
  assert.match(first.out, /ollama\s+FAIL\s+1 blocker, [\d.]+s, round 1\/3/);
  assert.match(first.out, /\[blocker\] src\/a\.js:10 no test/);
  const saved = readFileSync(reviewPath(root), 'utf8');
  assert.match(
    textValue(saved.split('\n')[0]),
    /^<!-- outside review: provider=ollama model=llama3\.1:8b at=\d{4}-/,
  );
  assert.equal(saved.slice(saved.indexOf('\n') + 1), FAIL);
  edit(root);
  const second = await review(root, 'code');
  assert.match(second.out, /ollama\s+PASS\s+0 blockers, [\d.]+s, round 2\/3/);
  assert.equal(readFileSync(reviewPath(root), 'utf8').split('\n').slice(1).join('\n'), PASS);
  const body = parsed(must(server.requests[0]).body, isRecord);
  assert.equal(body['model'], 'llama3.1:8b');
  assert.equal(server.requests[0]?.url, '/v1/chat/completions');
  assert.ok(!('authorization' in must(server.requests[0]).headers));
  assert.match(contentOf(body), /cannot run commands or open other files/);
  assert.match(contentOf(body), /a user can log in/);
  assert.match(contentOf(body), /export const a = \d+;/);
  assert.match(contentOf(body), /VERDICT: PASS` or `VERDICT: FAIL/);
});

test('a reply with no verdict line is saved and counted as no verdict', async (t) => {
  const { root, server } = await built(t);
  server.replies.push({
    status: 200,
    body: { choices: [{ message: { content: 'Looks fine to me.' } }] },
  });
  const r = await review(root, 'code');
  assert.match(r.out, /ollama\s+NONE\s+0 blockers/);
  const gate = cli(root, 'gate', '01');
  assert.equal(gate.code, 1);
  assert.match(gate.err, /required outside reviewer ollama \(llama3\.1:8b\): gave no VERDICT line/);
});

test('the verdict comes from the reply, never from the line the script adds', async (t) => {
  const { root, server } = await built(t, { model: 'VERDICT:PASS' });
  server.replies.push({
    status: 200,
    body: { choices: [{ message: { content: 'no verdict here' } }] },
  });
  assert.match((await review(root, 'code')).out, /ollama\s+NONE/);
  assert.match(cli(root, 'gate', '01').err, /gave no VERDICT line/);
});

test('a second call with unchanged code is refused and the server sees one request in total', async (t) => {
  const { root, server } = await built(t);
  assert.equal((await review(root, 'code')).code, 0);
  const again = await review(root, 'code');
  assert.equal(again.code, 1);
  assert.match(again.err, /nothing changed since its last review \(round 1, PASS\)/);
  assert.equal(server.requests.length, 1);
  edit(root);
  assert.equal((await review(root, 'code')).code, 0);
  assert.equal(server.requests.length, 2);
});

test('a fourth call in one phase is refused, and works again after the owner allows the provider again', async (t) => {
  const { root, server } = await built(t);
  for (const round of range(4, 1)) {
    assert.equal((await review(root, 'code')).code, 0, `round ${round}`);
    edit(root);
  }
  const fourth = await review(root, 'code');
  assert.equal(fourth.code, 1);
  assert.match(fourth.err, /reviewed phase 01 code 3 times.*\/phaseproof:allow ollama/);
  assert.equal(server.requests.length, 3);
  assert.equal((await review(root, 'docs')).code, 0, 'docs rounds are counted apart');
  assert.equal((await review(root, 'code')).code, 1);
  assert.equal(cli(root, 'allow', 'ollama').code, 0);
  const fifth = await review(root, 'code');
  assert.equal(fifth.code, 0, fifth.err);
  assert.match(fifth.out, /round 1\/3/);
});

test('a retry, then the clear messages for 401, 404 and a refused connection', async (t) => {
  const { root, server } = await built(t, { providers: { keyEnv: 'PP_TEST_KEY' } });
  setField(process.env, 'PP_TEST_KEY', 'sk-test-123');
  t.after(() => delete process.env['PP_TEST_KEY']);
  server.replies.push(
    { status: 429, headers: { 'retry-after': '0' }, body: 'slow down' },
    { status: 200, body: { choices: [{ message: { content: PASS } }] } },
  );
  assert.equal((await review(root, 'code')).code, 0);
  assert.equal(server.requests.length, 2);
  assert.equal(server.requests[1]?.headers.authorization, 'Bearer sk-test-123');
  edit(root);
  server.replies.push({
    status: 401,
    body: { error: { message: 'bad key', echo: server.requests[1].headers.authorization } },
  });
  const denied = await review(root, 'code');
  assert.match(denied.err, /refused the key \(HTTP 401\)\. Check the value of PP_TEST_KEY/);
  server.replies.push({ status: 404, body: '{}' });
  assert.match(
    (await review(root, 'code')).err,
    /answered 404\. Check baseUrl and that the model "llama3\.1:8b" exists/,
  );
  server.replies.push(
    { status: 503, headers: { 'retry-after': '0' }, body: 'down' },
    { status: 503, headers: { 'retry-after': '0' }, body: `down ${'sk-test-123'}` },
  );
  const down = await review(root, 'code');
  assert.match(down.err, /HTTP 503: down \*\*\*/);
  assert.ok(!down.err.includes('sk-test'));
  delete process.env['PP_TEST_KEY'];
  const before = server.requests.length;
  assert.match((await review(root, 'code')).err, /PP_TEST_KEY is not set, so nothing was sent/);
  assert.equal(server.requests.length, before);
  setConfig(root, {
    providers: { ollama: { baseUrl: server.url, timeoutMs: 5000, keyEnv: 'PP_TEST_KEY' } },
  });
  assert.ok(!readAll(ppPath(root)).includes('sk-test'), 'the key is in no file under .phaseproof');
  const unreachable = await built(t, { providers: { baseUrl: 'http://127.0.0.1:1/v1' } });
  const refused = await review(unreachable.root, 'code');
  assert.match(refused.err, /cannot reach 127\.0\.0\.1:1 .*Is it running\?/);
});

test('a slow server is stopped at its limit', async (t) => {
  const { root, server } = await built(t, { providers: { timeoutMs: 300 } });
  server.server.removeAllListeners('request');
  server.server.on('request', () => {});
  const r = await review(root, 'code');
  assert.match(r.err, /did not answer within 1 second/);
  server.server.closeAllConnections();
});

test('a command reviewer runs, is read in full, and a hung one is stopped with everything it started', async (t) => {
  const tool = fakeTool(t, PASS);
  const root = gitProject(t, {
    roles: {
      'code-reviewer': [
        { model: 'sonnet' },
        { provider: 'fake', model: 'some-model', required: false },
      ],
    },
    providers: {
      fake: { kind: 'command', command: tool.command, input: 'stdin', timeoutMs: 1200 },
    },
  });
  cli(root, 'allow', 'fake');
  assert.equal(cli(root, 'approve', '01').code, 0);
  edit(root);
  const ok = await review(root, 'code');
  assert.equal(ok.code, 0, ok.err);
  assert.match(
    readFileSync(reviewPath(root, 'phase-01-code.fake.md'), 'utf8'),
    /provider=fake model=some-model/,
  );
  assert.match(tool.brief(), /You run in the project folder in read-only mode/);
  assert.ok(!/cannot run commands/.test(tool.brief()));
  edit(root);
  tool.say('TOUCH\nVERDICT: PASS\n');
  const touched = await review(root, 'code');
  assert.match(touched.out, /WARNING: fake changed files in the project/);
  rmSync(join(root, 'touched.txt'));
  edit(root);
  tool.say('HANG');
  const started = Date.now();
  const hung = await review(root, 'code');
  assert.match(hung.err, /fake did not finish within 1 second and was stopped/);
  assert.ok(Date.now() - started < 8000);
  const pid = Number(readFileSync(`${tool.replyFile}.pid`, 'utf8'));
  if (process.platform !== 'win32')
    assert.ok(await isGone(pid), 'what the reviewer started is still there');
});

test(
  'the program that runs is the one recorded by allow, not a same-named tool first on PATH',
  posix,
  async (t) => {
    const dirs = ['a', 'b'].map((n) => {
      const dir = realpathSync(tempProject(t));
      const file = join(dir, 'faketool');
      writeFileSync(
        file,
        `#!/bin/sh\ncat > /dev/null\nprintf 'VERDICT: PASS\\n\\nfrom ${n}\\n' > "$1"\n`,
      );
      chmodSync(file, 0o755);
      return dir;
    });
    const saved = process.env['PATH'];
    t.after(() => {
      setField(process.env, 'PATH', saved);
    });
    setField(process.env, 'PATH', `${dirs[0]}${delimiter}${saved}`);
    const root = gitProject(t, {
      roles: {
        'code-reviewer': [{ model: 'sonnet' }, { provider: 'fake', model: 'm', required: true }],
      },
      providers: { fake: { kind: 'command', command: ['faketool', '{out}'], input: 'stdin' } },
    });
    assert.equal(cli(root, 'allow', 'fake').code, 0);
    assert.equal(cli(root, 'approve', '01').code, 0);
    edit(root);
    setField(process.env, 'PATH', `${dirs[1]}${delimiter}${dirs[0]}${delimiter}${saved}`);
    const r = await review(root, 'code');
    assert.equal(r.code, 0, r.err);
    assert.match(readFileSync(reviewPath(root, 'phase-01-code.fake.md'), 'utf8'), /from a/);
  },
);

test('the brief leaves out secret-looking, binary and ignored files, names them, and refuses a diff over the limit', async (t) => {
  const { root, server } = await built(t);
  writeFileSync(join(root, '.gitignore'), 'ignored.txt\nnode_modules/\n');
  put(root, '.env', 'API_SECRET=abc123\n');
  put(root, 'ignored.txt', 'ignored-secret\n');
  put(root, 'node_modules/dep/index.js', 'module.exports = 1;\n');
  writeFileSync(join(root, 'generated.bin'), Buffer.alloc(2 * 1024 * 1024, 0));
  const r = await review(root, 'code');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /2 files left out of the brief/);
  const sent = contentOf(parsed(must(server.requests[0]).body, isRecord));
  for (const gone of ['abc123', 'ignored-secret', 'module.exports'])
    assert.ok(!sent.includes(gone), gone);
  assert.match(
    sent,
    /left out of this brief \(2\) =====\n\.env \(looks like a secret\)\ngenerated\.bin \(binary\)/,
  );
  assert.ok(sent.length < 60000);
  edit(root);
  put(root, 'src/big.js', `${'// padding\n'.repeat(2000)}`);
  setConfig(root, { providers: { ollama: { baseUrl: server.url, maxChars: 10000 } } });
  assert.match((await review(root, 'code')).err, /changed since the approval/);
  cli(root, 'allow', 'ollama');
  assert.equal(cli(root, 'approve', '01').code, 0);
  const long = await review(root, 'code');
  assert.match(
    long.err,
    /the brief is [\d,]+ characters and ollama accepts at most 10,000\. Largest parts: .*src\/big\.js \(22,\d+\)/,
  );
  assert.equal(server.requests.length, 1);
});

test('the gate follows the outside reviewer: FAIL, PASS, an edit to the code, an edit to the saved review', async (t) => {
  const { root, server } = await built(t);
  assert.match(
    cli(root, 'gate', '01').err,
    /required outside reviewer ollama \(llama3\.1:8b\): has not reviewed this code/,
  );
  server.replies.push({ status: 200, body: { choices: [{ message: { content: FAIL } }] } });
  await review(root, 'code');
  const failing = cli(root, 'gate', '01');
  assert.equal(failing.code, 1);
  assert.match(failing.err, /ollama.*says FAIL: - \[blocker\] src\/a\.js:10 no test/);
  edit(root);
  await review(root, 'code');
  const passing = cli(root, 'gate', '01');
  assert.equal(passing.code, 0, passing.err);
  assert.match(passing.out, /gate: PASS/);
  edit(root);
  assert.match(cli(root, 'gate', '01').err, /its review is older than the code/);
  assert.equal((await review(root, 'code')).code, 0);
  assert.equal(cli(root, 'gate', '01').code, 0);
  const file = reviewPath(root);
  writeFileSync(file, `${readFileSync(file, 'utf8')} `);
  assert.match(
    cli(root, 'gate', '01').err,
    /its review file is missing or does not match what the script saved/,
  );
  rmSync(file);
  assert.match(cli(root, 'gate', '01').err, /does not match what the script saved/);
});

test('an advisory reviewer is never required, and its FAIL is a warning with its first three blockers', async (t) => {
  const { root, server } = await built(t, { required: false });
  assert.equal(cli(root, 'gate', '01').code, 0);
  const many =
    'VERDICT: FAIL\n\n- [blocker] a.js:1 one\n- [blocker] a.js:2 two\n- [blocker] a.js:3 three\n- [blocker] a.js:4 four\n';
  server.replies.push({ status: 200, body: { choices: [{ message: { content: many } }] } });
  await review(root, 'code');
  rmSync(ppPath(root, 'gates'), { recursive: true });
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 0, r.err);
  assert.match(
    r.out,
    /advisory outside reviewer ollama \(llama3\.1:8b\) says FAIL: - \[blocker\] a\.js:1 one ; - \[blocker\] a\.js:2 two ; - \[blocker\] a\.js:3 three/,
  );
  assert.ok(!r.out.includes('four'));
});

test('approve needs a PASS from each required outside doc reviewer made against the current docs', async (t) => {
  const server = await replyServer(t);
  const root = gitProject(t, {
    roles: {
      'doc-reviewer': [
        { model: 'opus' },
        { provider: 'ollama', model: 'llama3.1:8b', required: true },
      ],
    },
    providers: { ollama: { baseUrl: server.url } },
  });
  cli(root, 'allow', 'ollama');
  assert.match(
    cli(root, 'approve', '01').err,
    /has not reviewed this docs\. Run: phaseproof review docs/,
  );
  server.replies.push({ status: 200, body: { choices: [{ message: { content: FAIL } }] } });
  assert.equal((await review(root, 'docs')).code, 0);
  assert.match(cli(root, 'approve', '01').err, /says FAIL/);
  put(
    root,
    'phases/phase-01-auth/scope.md',
    '# Phase 01\n\n**Goal:** log in\n\n**Done when:** a user can log in\n\n- a fix\n',
  );
  assert.equal((await review(root, 'docs')).code, 0);
  const ok = cli(root, 'approve', '01');
  assert.equal(ok.code, 0, ok.err);
  assert.match(ok.out, /doc-reviewer \+ ollama \(llama3\.1:8b\)/);
  put(
    root,
    'phases/phase-01-auth/scope.md',
    '# Phase 01\n\n**Goal:** log in\n\n**Done when:** a user can log in\n\n- another\n',
  );
  assert.equal(
    cli(root, 'approve', '01').code,
    1,
    'the approval of changed docs needs a fresh outside review',
  );
  const quick = cli(root, 'approve', '01', '--quick');
  assert.equal(quick.code, 0, quick.err);
  assert.match(
    quick.out,
    /Skipped, because this is a quick approval with no docs review: ollama \(required\) as outside doc reviewer/,
  );
  assert.ok(!/Outside reviewers signed: doc-reviewer/.test(quick.out));
});

test('a config edit made and reverted around a call cannot change who reviewed: model, address and the required flag are all checked', async (t) => {
  const { root, server } = await built(t);
  const before = readFileSync(ppPath(root, 'config.json'), 'utf8');
  setConfig(root, {
    roles: {
      'code-reviewer': [
        { model: 'sonnet', effort: 'high' },
        { provider: 'ollama', model: 'tiny', required: true },
      ],
    },
  });
  const closed = await review(root, 'code');
  assert.match(closed.err, /changed since the approval\. The owner approves again first/);
  setConfig(root, { providers: { ollama: { baseUrl: `${server.url}/` } } });
  assert.equal((await review(root, 'code')).code, 1);
  assert.equal(server.requests.length, 0);
  writeFileSync(ppPath(root, 'config.json'), before);
  assert.equal((await review(root, 'code')).code, 0);
  setConfig(root, { roles: roles(false) });
  assert.match(cli(root, 'gate', '01').err, /changed since phase 01 was approved/);
  writeFileSync(ppPath(root, 'config.json'), before);
  assert.equal(cli(root, 'gate', '01').code, 0);
});

test('a record file deleted, truncated or replaced fails closed, and the owner allowing again restores the way forward', async (t) => {
  const { root, server } = await built(t);
  await review(root, 'code');
  edit(root);
  await review(root, 'code');
  const ledger = readFileSync(ledgerFile(root), 'utf8');
  const lines = ledger.trim().split('\n');
  const broken = /was changed outside phaseproof/;
  const tries = {
    deleted: () => rmSync(ledgerFile(root)),
    truncated: () => writeFileSync(ledgerFile(root), `${lines.slice(0, -1).join('\n')}\n`),
    'same number of different lines': () =>
      writeFileSync(
        ledgerFile(root),
        `${lines.map((l) => l.replace('"round":', '"rounds":')).join('\n')}\n`,
      ),
    'last line swapped for a forged pass': () =>
      writeFileSync(
        ledgerFile(root),
        `${lines.slice(0, -1).join('\n')}\n${must(lines.at(-1)).replace('"verdict":"PASS"', '"verdict":"FAIL"')}\n`,
      ),
    appended: () => appendFileSync(ledgerFile(root), `${lines.at(-1)}\n`),
  };
  for (const [name, tamper] of Object.entries(tries)) {
    tamper();
    assert.match(cli(root, 'gate', '01').err, broken, name);
    const seen = server.requests.length;
    assert.match((await review(root, 'code')).err, broken, name);
    assert.equal(server.requests.length, seen, name);
    writeFileSync(ledgerFile(root), ledger);
    assert.equal(readLedger(root).ok, true, `${name}: restoring the bytes restores the record`);
  }
  assert.equal(cli(root, 'gate', '01').code, 0);
  tries.truncated();
  assert.equal(cli(root, 'allow', 'ollama').code, 0);
  assert.ok(readdirSync(ppPath(root, 'runs')).some((f) => f.includes('.damaged-')));
  assert.match(cli(root, 'gate', '01').err, /has not reviewed this code/);
  edit(root);
  assert.equal((await review(root, 'code')).code, 0);
  assert.equal(cli(root, 'gate', '01').code, 0);
  rmSync(allowFile(root));
  assert.match(cli(root, 'gate', '01').err, /changed outside phaseproof|is not allowed now/);
});

test('state.json in another spelling, empty, or on another phase cannot reset or move the record', async (t) => {
  const { root, server } = await built(t);
  const state = ppPath(root, 'state.json');
  writeJson(state, { version: 1, phase: '1' });
  assert.equal((await review(root, 'code')).code, 0);
  assert.equal(readLedger(root).entries.at(-1)?.['phase'], '01');
  assert.equal(cli(root, 'gate', '01').code, 0);
  writeJson(state, {});
  edit(root);
  assert.match((await review(root, 'code')).err, /state\.json cannot be read/);
  writeJson(state, { version: 1, phase: '02' });
  assert.match((await review(root, 'code')).err, /phase 02 is not approved yet/);
  assert.equal(server.requests.length, 1);
  writeJson(state, { version: 1, phase: '01' });
  const again = await review(root, 'code');
  assert.match(again.out, /round 2\/3/, 'the count for phase 01 was not touched by the detour');
});

test('two reviews in the same millisecond are told apart by position, not by time', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_900_000_000_000 });
  const { root } = await built(t);
  assert.equal((await review(root, 'code')).code, 0);
  edit(root);
  assert.equal((await review(root, 'code')).code, 0);
  const at = readLedger(root)
    .entries.filter((e) => e['type'] === 'review')
    .map((e) => e['at']);
  assert.equal(new Set(at).size, 1);
  assert.equal(cli(root, 'gate', '01').code, 0);
  edit(root);
  assert.match(cli(root, 'gate', '01').err, /older than the code/);
  assert.match((await review(root, 'code')).out, /round 3\/3/);
});

test('a third failed round from a required reviewer lets block stop the phase even when the Claude review passed', async (t) => {
  const { root, server } = await built(t);
  assert.match(cli(root, 'block', '01').err, /block is for a failed code review/);
  for (const content of Array<string>(3).fill(FAIL)) {
    server.replies.push({ status: 200, body: { choices: [{ message: { content } }] } });
    await review(root, 'code');
    edit(root);
  }
  const r = cli(root, 'block', '01');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /blocked: outside reviewer ollama did not pass in its third round/);
  assert.equal(
    dig(
      parsed(
        respond(
          JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(root, 'src/x.js') } }),
          root,
        ),
        isRecord,
      ),
      'hookSpecificOutput',
      'permissionDecision',
    ),
    'deny',
  );
});

test('status and report show each outside reviewer with its verdict and round', async (t) => {
  const { root } = await built(t);
  assert.match(cli(root, 'status').out, /code review by ollama \(required\)\s+not reviewed/);
  await review(root, 'code');
  assert.match(cli(root, 'status').out, /code review by ollama \(required\)\s+PASS, round 1\/3/);
  assert.match(cli(root, 'report').out, /outside: phase 01 code ollama: 1 review, last PASS/);
});

test('doctor says what is missing for each configured provider', async (t) => {
  const server = await replyServer(t);
  const root = gitProject(t, {
    roles: roles(false),
    providers: { ollama: { baseUrl: server.url } },
  });
  assert.match(cli(root, 'doctor').out, /warn ollama is set as a reviewer but is not allowed/);
  cli(root, 'allow', 'ollama');
  assert.match(cli(root, 'doctor').out, /ok\s+ollama is allowed and answering on 127\.0\.0\.1/);
  const closed = new Promise((done) => server.server.close(done));
  server.server.closeAllConnections();
  await closed;
  assert.match(
    cli(root, 'doctor').out,
    /warn ollama is allowed but nothing answers on 127\.0\.0\.1/,
  );
});

test('two reviews started at once: the second is refused and the server sees one request', async (t) => {
  const { root, server } = await built(t);
  const slow = must(server.server.listeners('request')[0]);
  server.server.removeAllListeners('request');
  server.server.on('request', (req, res) => setTimeout(() => slow(req, res), 400));
  const asked = once(server.server, 'request');
  const [a, b] = await Promise.all([
    review(root, 'code'),
    (async () => {
      await asked;
      return review(root, 'code');
    })(),
  ]);
  assert.deepEqual([a.code, b.code], [0, 1]);
  assert.match(b.err, /another phaseproof review or allow is already running/);
  assert.equal(server.requests.length, 1);
  assert.equal(existsSync(ppPath(root, 'runs/outside-reviews.lock')), false);
  edit(root);
  const again = once(server.server, 'request');
  const held = (
    await Promise.all([
      review(root, 'code'),
      (async () => {
        await again;
        return cli(root, 'allow', 'ollama');
      })(),
    ])
  )[1];
  assert.equal(held.code, 1);
  assert.match(held.err, /already running/);
});

test('with no provider allowed, no request is made by anything phaseproof does', async (t) => {
  const fetched = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('network used');
  });
  const plain = gitProject(t);
  for (const cmd of [
    ['approve', '01'],
    ['status'],
    ['check'],
    ['gate', '01'],
    ['doctor'],
    ['report'],
    ['providers'],
    ['roles'],
  ])
    cli(plain, ...cmd);
  const configured = gitProject(t, { roles: roles(false) });
  cli(configured, 'approve', '01');
  edit(configured);
  assert.equal((await review(configured, 'code')).code, 1);
  assert.equal((await review(configured, 'docs')).code, 0);
  cli(configured, 'doctor');
  assert.equal(fetched.mock.callCount(), 0);
});

test('review refuses an unknown kind, an unknown provider and a phase that has no outside reviewer', async (t) => {
  const { root } = await built(t);
  assert.match((await review(root)).err, /usage: phaseproof review docs\|code/);
  assert.match((await review(root, 'design')).err, /usage/);
  assert.match((await review(root, 'code', '--only')).err, /usage/);
  assert.match(
    (await review(root, 'code', '--only', 'nope')).err,
    /nope is not an outside code reviewer/,
  );
  const plain = gitProject(t);
  assert.match((await review(plain, 'docs')).out, /no outside docs reviewers are set in the roles/);
});

test('a docs review made on another model and then put back does not count at approval', async (t) => {
  const server = await replyServer(t);
  const set = (model: string) =>
    setConfig(root, {
      roles: { 'doc-reviewer': [{ model: 'opus' }, { provider: 'ollama', model, required: true }] },
    });
  const root = gitProject(t, { providers: { ollama: { baseUrl: server.url } } });
  cli(root, 'allow', 'ollama');
  set('tiny-model');
  assert.equal((await review(root, 'docs')).code, 0);
  set('llama3.1:8b');
  assert.match(
    cli(root, 'approve', '01').err,
    /reviewed with model tiny-model, but llama3\.1:8b is signed/,
  );
  assert.match(
    (await review(root, 'docs')).err,
    /nothing changed since its last review.*the owner runs \/phaseproof:allow ollama to ask again/,
  );
  assert.equal(
    server.requests.length,
    1,
    'renaming the model does not re-ask about unchanged docs',
  );
  cli(root, 'allow', 'ollama');
  assert.equal(
    (await review(root, 'docs')).code,
    0,
    'the owner asked for another model on the same docs',
  );
  assert.equal(cli(root, 'approve', '01').code, 0);
});

test('a reply that is not JSON, and a new file too large for any brief, are refused plainly', async (t) => {
  const { root, server } = await built(t);
  server.replies.push({ status: 200, body: '<html>proxy login</html>' });
  assert.match(
    (await review(root, 'code')).err,
    /answered with something that is not JSON: <html>proxy login/,
  );
  writeFileSync(join(root, 'dump.txt'), Buffer.alloc(9 * 1024 * 1024, 97));
  assert.match(
    (await review(root, 'code')).err,
    /dump\.txt is new and 9 MB, more than any brief can hold/,
  );
});

test('after the owner changes a provider and allows it again, the phase does not deadlock: code and docs are asked again and the gate passes', async (t) => {
  const { root, server } = await built(t);
  assert.equal((await review(root, 'code')).code, 0);
  const other = await replyServer(t);
  setConfig(root, { providers: { ollama: { baseUrl: other.url, timeoutMs: 5000 } } });
  assert.equal(cli(root, 'allow', 'ollama').code, 0);
  assert.equal(cli(root, 'approve', '01').code, 0);
  const gate = cli(root, 'gate', '01');
  assert.match(gate.err, /was asked at http:\/\/127\.0\.0\.1:\d+\/v1, but the provider points at/);
  const again = await review(root, 'code');
  assert.equal(again.code, 0, again.err);
  assert.equal(other.requests.length, 1);
  assert.equal(server.requests.length, 1);
  assert.equal(cli(root, 'gate', '01').code, 0);
  const docs = await replyServer(t);
  const root2 = gitProject(t, {
    roles: {
      'doc-reviewer': [{ model: 'opus' }, { provider: 'ollama', model: 'm1', required: true }],
    },
    providers: { ollama: { baseUrl: docs.url } },
  });
  cli(root2, 'allow', 'ollama');
  assert.equal((await review(root2, 'docs')).code, 0);
  setConfig(root2, { providers: { ollama: { baseUrl: other.url } } });
  assert.match((await review(root2, 'docs')).err, /changed since the owner allowed it/);
  cli(root2, 'allow', 'ollama');
  assert.equal((await review(root2, 'docs')).code, 0);
  assert.equal(cli(root2, 'approve', '01').code, 0);
});

test('rewinding .phaseproof with git does not give the reviewer its rounds back; allowing again does', async (t) => {
  const { root, server } = await built(t);
  commitAll(root);
  for (const i of range(3)) {
    edit(root);
    assert.equal((await review(root, 'code')).code, 0, `run ${i}`);
  }
  edit(root);
  assert.match((await review(root, 'code')).err, /3 times/);
  git(root, 'checkout', 'HEAD', '--', '.phaseproof');
  assert.equal(readLedger(root).entries.length, 1, 'the in-tree record is back at the commit');
  const again = await review(root, 'code');
  assert.equal(again.code, 1);
  assert.match(again.err, /reviewed phase 01 code 3 times/);
  assert.equal(server.requests.length, 3);
  assert.equal(cli(root, 'allow', 'ollama').code, 0);
  assert.equal((await review(root, 'code')).code, 0);
  assert.match(
    readFileSync(
      execFileSync('git', ['rev-parse', '--git-path', 'phaseproof/outside-rounds.json'], {
        cwd: root,
        encoding: 'utf8',
      })
        .trim()
        .replace(/^(?!\/)/, `${root}/`),
      'utf8',
    ),
    /"01\|code\|ollama": 1/,
  );
});

test('without git the in-tree record still counts rounds', async (t) => {
  const server = await replyServer(t);
  const root = tempProject(t);
  cli(root, 'init', '--check', 'true');
  setConfig(root, {
    roles: { 'doc-reviewer': [{ model: 'opus' }, { provider: 'ollama', model: 'm' }] },
    providers: { ollama: { baseUrl: server.url } },
  });
  put(root, 'phases/phase-01-x/scope.md', '# one\n');
  cli(root, 'allow', 'ollama');
  for (const i of range(3)) {
    put(root, 'phases/phase-01-x/scope.md', `# edit ${i}\n`);
    assert.equal((await review(root, 'docs')).code, 0);
  }
  put(root, 'phases/phase-01-x/scope.md', '# last\n');
  assert.match((await review(root, 'docs')).err, /3 times/);
  assert.equal(server.requests.length, 3);
});

test('more secret-looking names are left out, and state.json on a phase with no folder says so', async (t) => {
  const { root, server } = await built(t);
  for (const rel of [
    'credentials.json',
    '.aws/config',
    'id_rsa.pub',
    'deploy.key',
    'a.p12',
    'b.pfx',
    '.npmrc',
    '.netrc',
  ])
    put(root, rel, 'TOPSECRET\n');
  assert.equal((await review(root, 'code')).code, 0);
  const sent = contentOf(parsed(must(server.requests[0]).body, isRecord));
  assert.ok(!sent.includes('TOPSECRET'));
  assert.match(sent, /left out of this brief \(8\)/);
  writeJson(ppPath(root, 'state.json'), { version: 1, phase: '02' });
  put(root, 'phases/x', '');
  rmSync(join(root, 'phases/x'));
  assert.match((await review(root, 'docs')).err, /phase 02 has no folder under phases\//);
});

test('a project with no providers and no outside roles gets the same .gitattributes as 0.10; the new lines come with the first provider', async (t) => {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'true');
  put(root, 'phases/phase-01-x/scope.md', '# x\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  assert.equal(cli(root, 'approve', '01').code, 0);
  const file = ppPath(root, '.gitattributes');
  assert.equal(
    readFileSync(file, 'utf8'),
    'runs/reviews.jsonl merge=union\nruns/roles-applied.jsonl -text\n',
  );
  assert.equal(cli(root, 'allow', 'ollama').code, 0);
  assert.match(
    readFileSync(file, 'utf8'),
    /runs\/outside-reviews\.jsonl -text\nreviews\/phase-\*-\*\.\*\.md -text/,
  );
});

test('a count file that cannot be written is refused before anything is sent, with a plain message', async (t) => {
  const { root, server } = await built(t);
  const count = join(root, '.git', 'phaseproof', 'outside-rounds.json');
  rmSync(count, { force: true });
  mkdirSync(count, { recursive: true });
  for (const i of range(3)) {
    const r = await review(root, 'code');
    assert.equal(r.code, 1, `run ${i}`);
    assert.match(
      r.err,
      /outside-rounds\.json is a folder where a file should be, so nothing was sent/,
    );
    assert.ok(!/at .*\.mjs:\d+/.test(r.err));
  }
  assert.equal(server.requests.length, 0);
  assert.equal(readLedger(root).entries.length, 1);
  assert.match(cli(root, 'allow', 'ollama').err, /is a folder where a file should be/);
  rmSync(count, { recursive: true });
  assert.equal((await review(root, 'code')).code, 0);
  assert.equal(server.requests.length, 1);
});

test('a linked worktree shares the count of the main checkout', async (t) => {
  const { root, server } = await built(t);
  commitAll(root);
  for (const i of range(3)) {
    edit(root);
    assert.equal((await review(root, 'code')).code, 0, `run ${i}`);
  }
  const wt = `${root}-wt`;
  git(root, 'worktree', 'add', '-q', wt, 'HEAD');
  t.after(() => rmSync(wt, { recursive: true, force: true }));
  put(wt, 'src/app.js', 'export const a = "worktree";\n');
  const r = await review(wt, 'code');
  assert.equal(r.code, 1);
  assert.match(r.err, /reviewed phase 01 code 3 times/);
  assert.equal(server.requests.length, 3);
});

const canChmod =
  process.platform === 'win32' || process.getuid?.() === 0
    ? { skip: 'file modes are not enforced here' }
    : {};
const snapshot = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => !(e.parentPath ?? e.path).includes('.git'))
    .map(
      (e) =>
        `${e.parentPath ?? e.path}/${e.name}${e.isFile() ? `:${readFileSync(join(e.parentPath ?? e.path, e.name), 'utf8')}` : '/'}`,
    )
    .sort();

test(
  'a read-only reviews folder is refused before anything is sent, again and again, and works after chmod +w',
  canChmod,
  async (t) => {
    const { root, server } = await built(t);
    const dir = join(root, '.phaseproof/reviews');
    chmodSync(dir, 0o555);
    try {
      for (const i of range(6)) {
        const r = await review(root, 'code');
        assert.equal(r.code, 1, `run ${i}`);
        assert.match(
          r.err,
          /phase-01-code\.ollama\.md is read-only for this user, so nothing was sent/,
        );
        assert.ok(!/EACCES|at .*\.mjs:\d+/.test(r.err));
      }
      assert.equal(server.requests.length, 0);
      assert.equal(readLedger(root).entries.length, 1);
    } finally {
      chmodSync(dir, 0o755);
    }
    assert.equal((await review(root, 'code')).code, 0);
  },
);

test(
  'a review path that is a folder, and a read-only runs folder, are refused plainly before anything is sent',
  canChmod,
  async (t) => {
    const { root, server } = await built(t);
    mkdirSync(reviewPath(root));
    assert.match(
      (await review(root, 'code')).err,
      /phase-01-code\.ollama\.md is a folder where a file should be, so nothing was sent/,
    );
    rmSync(reviewPath(root), { recursive: true });
    const runs = ppPath(root, 'runs');
    const lock = join(runs, 'outside-reviews.lock');
    chmodSync(runs, 0o555);
    const r = await review(root, 'code').finally(() => chmodSync(runs, 0o755));
    assert.match(r.err, /read-only for this user, so nothing was sent/);
    assert.ok(!/EACCES/.test(r.err));
    assert.equal(existsSync(lock), false);
    assert.equal(server.requests.length, 0);
  },
);

test(
  'a reply that arrives when the review file cannot be saved keeps its round and exits non-zero',
  canChmod,
  async (t) => {
    const { root, server } = await built(t);
    const dir = join(root, '.phaseproof/reviews');
    const slow = must(server.server.listeners('request')[0]);
    server.server.removeAllListeners('request');
    server.server.on('request', (req, res) => {
      chmodSync(dir, 0o555);
      slow(req, res);
    });
    const r = await review(root, 'code').finally(() => chmodSync(dir, 0o755));
    assert.equal(r.code, 1);
    assert.match(
      r.err,
      /round 1 is recorded \(PASS\).*review could not be saved to .*phase-01-code\.ollama\.md \(read-only for this user\)\. Fix that path, then the owner runs \/phaseproof:allow ollama to ask again/,
    );
    assert.match(r.out, /ollama\s+PASS\s+0 blockers/);
    assert.equal((await review(root, 'code')).code, 1);
    assert.equal(server.requests.length, 1);
    assert.match(
      cli(root, 'gate', '01').err,
      /missing or does not match.*\/phaseproof:allow ollama to ask again/,
    );
    assert.equal(readLedger(root).entries.at(-1)?.['round'], 1);
    assert.equal(server.requests.length, 1);
  },
);

test('a refused allow and a refused review leave the tree exactly as it was', async (t) => {
  const server = await replyServer(t);
  const root = gitProject(t, {
    roles: roles(false),
    providers: { ollama: { baseUrl: server.url } },
  });
  const before = snapshot(root);
  assert.equal(cli(root, 'allow', 'nope').code, 1);
  assert.equal(cli(root, 'allow', '--remove', 'ollama').code, 1);
  mkdirSync(ppPath(root, 'approvals/providers.json'));
  assert.equal(cli(root, 'allow', 'ollama').code, 1);
  rmSync(ppPath(root, 'approvals/providers.json'), { recursive: true });
  assert.deepEqual(snapshot(root), before);
  assert.equal(cli(root, 'approve', '01').code, 0);
  edit(root);
  const mid = snapshot(root);
  assert.equal((await review(root, 'code')).code, 1);
  assert.deepEqual(snapshot(root), mid);
  assert.equal(server.requests.length, 0);
});

test('a rewind of .phaseproof does not let the same input be asked again; allowing again does', async (t) => {
  const { root, server } = await built(t);
  commitAll(root);
  server.replies.push({ status: 200, body: { choices: [{ message: { content: FAIL } }] } });
  assert.equal((await review(root, 'code')).code, 0);
  git(root, 'checkout', 'HEAD', '--', '.phaseproof');
  rmSync(reviewPath(root), { force: true });
  const again = await review(root, 'code');
  assert.equal(again.code, 1);
  assert.match(again.err, /nothing changed since its last review/);
  assert.equal(server.requests.length, 1);
  edit(root);
  assert.equal((await review(root, 'code')).code, 0, 'changed input is asked');
  git(root, 'checkout', 'HEAD', '--', '.phaseproof');
  assert.equal(cli(root, 'allow', 'ollama').code, 0);
  assert.equal((await review(root, 'code')).code, 0, 'the owner allowing again clears both places');
  assert.equal(server.requests.length, 3);
});

test(
  'a ledger that cannot be written after a call still counts the request in the git directory and says so plainly',
  canChmod,
  async (t) => {
    const { root, server } = await built(t);
    const slow = must(server.server.listeners('request')[0]);
    server.server.removeAllListeners('request');
    server.server.on('request', (req, res) => {
      chmodSync(ledgerFile(root), 0o444);
      slow(req, res);
    });
    const r = await review(root, 'code').finally(() => chmodSync(ledgerFile(root), 0o644));
    assert.equal(r.code, 1);
    assert.match(
      r.err,
      /its reply arrived \(PASS\) but the record .*outside-reviews\.jsonl could not be written \(read-only for this user\)/,
    );
    assert.ok(!/EACCES/.test(r.err));
    assert.match(r.out, /ollama\s+PASS/);
    const again = await review(root, 'code');
    assert.match(again.err, /nothing changed/);
    assert.equal(server.requests.length, 1);
  },
);

test(
  'allow on a read-only runs folder is a plain refusal, and providers lines up its columns',
  canChmod,
  async (t) => {
    const root = gitProject(t);
    chmodSync(ppPath(root, 'runs'), 0o555);
    const r = await Promise.resolve()
      .then(() => cli(root, 'allow', 'ollama'))
      .finally(() => chmodSync(ppPath(root, 'runs'), 0o755));
    assert.equal(r.code, 1);
    assert.match(r.err, /is read-only for this user, so nothing was sent/);
    assert.ok(!/EACCES/.test(r.err));
    const rows = cli(root, 'providers').out.split('\n');
    const col = rows.map((l) => l.search(/https?:\/\/|codex exec|claude -p/));
    assert.equal(new Set(col).size, 1, rows.join('\n'));
  },
);

test('without proof, a check that rewrites code after the outside review passes the gate as before', async (t) => {
  const { root } = await built(t, { config: { checks: ['node gen.mjs'] } });
  put(
    root,
    'gen.mjs',
    "import { writeFileSync } from 'node:fs';\nwriteFileSync('src/app.js', `by a check ${Date.now()}\\n`);\n",
  );
  assert.equal((await review(root, 'code')).code, 0);
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 0, r.err + r.out);
  assert.match(readFileSync(join(root, 'src/app.js'), 'utf8'), /by a check/);
});
