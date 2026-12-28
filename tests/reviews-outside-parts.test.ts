// What goes into a brief, and how a reviewer on this computer or over HTTP is asked, part by part.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assemble, changedIn, checkSize, instructionsOf, looksSecret } from '../src/reviews/brief';
import { duration, messageOf, outsideFile, plural, refusalFor } from '../src/reviews/outside';
import { buildBrief } from '../src/reviews/io/brief';
import { askCommand } from '../src/reviews/io/command';
import { askHttp } from '../src/reviews/io/http';
import { takeLock } from '../src/reviews/io/lock';
import { run, tail } from '../src/reviews/io/process';
import { commitAll, git, gitProject, parsed, put, replyServer, tempProject } from './helpers';
import type { CommandProvider } from '../src/reviews/io/command';
import type { HttpProvider } from '../src/reviews/io/http';
import { isRecord } from '../src/kernel';
import { must } from './guards';

const provider = (
  server: { readonly url: string },
  more: Partial<HttpProvider> = {},
): HttpProvider => ({
  kind: 'http',
  baseUrl: `${server.url}//`,
  keyEnv: 'K',
  headers: {},
  timeoutMs: 5000,
  maxChars: 1000,
  ...more,
});
const question = (env: NodeJS.ProcessEnv = { K: 'sk-1' }) => ({
  model: 'm',
  brief: 'the brief',
  env,
});

test('names that look like secrets are caught in any folder', () => {
  for (const path of [
    '.env',
    'a/.env.local',
    '.npmrc',
    'b/.netrc',
    'credentials.json',
    'id_rsa',
    'x/id_ed25519.pub',
    'k.PEM',
    'a.keystore',
    'home/.aws/config',
    'h\\.aws\\x',
  ]) {
    assert.equal(looksSecret(path), true, path);
  }
  for (const path of ['env.ts', 'a/.environment', 'keys.md', 'aws/config', 'monkey.ts'])
    assert.equal(looksSecret(path), false, path);
});

test('numstat records give the path, and which files are binary', () => {
  assert.deepEqual(changedIn('1\t2\ta b.js\0-\t-\tc\td.bin\0'), [
    { path: 'a b.js', isBinary: false },
    { path: 'c\td.bin', isBinary: true },
  ]);
  assert.deepEqual(changedIn(''), []);
});

test('a brief names what was left out, and its largest parts when it is too long', () => {
  const sections = [
    { path: 'small', text: 'a' },
    { path: 'big', text: 'b'.repeat(2000), isDiff: true },
    { path: 'mid', text: 'c'.repeat(30) },
    { path: 'tiny', text: '' },
  ];
  const brief = assemble({
    providerKind: 'http',
    title: 'T.',
    sections,
    left: [{ path: '.env', why: 'looks like a secret' }],
  });
  assert.match(
    brief.text,
    /^You are reviewing from text only\..*\n\nT\.\n\n===== small =====\na\n\n===== diff: big =====/,
  );
  assert.match(
    brief.text,
    /===== left out of this brief \(1\) =====\n\.env \(looks like a secret\)\n\nReply in the shape/,
  );
  assert.deepEqual(brief.largest, ['big (2,000)', 'mid (30)', 'small (1)']);
  assert.doesNotThrow(() => checkSize(brief, brief.text.length, 'p'));
  assert.throws(
    () => checkSize(brief, brief.text.length - 1, 'p'),
    /accepts at most .*Largest parts: big \(2,000\), mid \(30\), small \(1\)\. Nothing was sent/s,
  );
  const inFolder = assemble({ providerKind: 'command', title: 'T.', sections: [], left: [] });
  assert.match(inFolder.text, /^You run in the project folder/);
  assert.doesNotMatch(inFolder.text, /left out/);
  assert.equal(instructionsOf('---\nname: x\n---\n\nRead.\n---\n'), 'Read.\n---');
});

test('words about a reviewer', () => {
  assert.equal(plural(1, 'file'), '1 file');
  assert.equal(plural(0, 'file'), '0 files');
  assert.deepEqual([0, 1000, 59999, 60000, 150000].map(duration), [
    '1 second',
    '1 second',
    '60 seconds',
    '1 minute',
    '3 minutes',
  ]);
  assert.match(refusalFor('x', 'not allowed'), /^x is not allowed\./);
  assert.match(refusalFor('x', 'changed'), /^x's settings changed/);
  assert.equal(messageOf(new Error('no')), 'no');
  assert.equal(messageOf('no'), 'undefined');
  assert.equal(
    outsideFile('/r', { phase: '01', kind: 'code' }, 'p'),
    join('/r', '.phaseproof', 'reviews', 'phase-01-code.p.md'),
  );
});

test('a brief for code holds the changes since the base, and no secret', (t) => {
  const root = gitProject(t);
  put(root, 'docs/learnings.md', '- cents (applies to: src/)\n');
  put(root, 'gone.pem', 'PEM-OLD');
  commitAll(root);
  const base = git(root, 'rev-parse', 'HEAD').trim();
  put(root, 'src/app.js', 'const added = 1;\n');
  put(root, 'gone.pem', 'PEM-NEW');
  put(root, '.env', 'TOKEN=zzz');
  put(root, 'data.bin', 'a\0b');
  put(root, '.phaseproof/notes.txt', 'STATE-NOTE');
  const reviewing = { kind: 'code', phase: '01', provider: { kind: 'http' }, base };
  const { text, left } = buildBrief(root, reviewing);
  assert.match(text, /Phase 01, code review\. Base commit: [0-9a-f]{40}\./);
  assert.match(text, /const added = 1;/);
  assert.match(text, /===== bound facts =====/);
  assert.doesNotMatch(text, /PEM-|TOKEN=zzz|STATE-NOTE/);
  assert.deepEqual(left.map((each) => `${each.path}:${each.why}`).sort(), [
    '.env:looks like a secret',
    'data.bin:binary',
    'gone.pem:looks like a secret',
  ]);
  assert.throws(() => buildBrief(root, { ...reviewing, base: null }), /no approval base/);
  assert.throws(() => buildBrief(root, { ...reviewing, phase: '09' }), /no scope\.md/);
  const docs = buildBrief(root, { kind: 'docs', phase: '01', provider: { kind: 'command' } });
  assert.match(docs.text, /===== docs\/learnings\.md =====/);
  assert.doesNotMatch(docs.text, /const added/);
  put(root, 'huge.txt', 'x'.repeat(9 * 1024 * 1024));
  assert.throws(() => buildBrief(root, reviewing), /huge\.txt is new and 9 MB/);
});

test('an HTTP reviewer is sent the brief and the key, and its text comes back', async (t) => {
  const server = await replyServer(t);
  server.replies.push(server.reply('VERDICT: PASS'));
  assert.equal(
    await askHttp(provider(server, { headers: { 'x-a': '1' } }), question()),
    'VERDICT: PASS',
  );
  const [sent] = server.requests;
  assert.equal(sent?.url, '/v1/chat/completions');
  assert.equal(sent?.headers.authorization, 'Bearer sk-1');
  assert.equal(sent?.headers['x-a'], '1');
  assert.deepEqual(parsed(must(sent).body, isRecord), {
    model: 'm',
    messages: [{ role: 'user', content: 'the brief' }],
    stream: false,
  });
  await assert.rejects(
    askHttp(provider(server), question({})),
    /K is not set, so nothing was sent/,
  );
  assert.equal(server.requests.length, 1);
});

test('choices may be an object with a "0" in it', async (t) => {
  const server = await replyServer(t);
  server.replies.push({
    status: 200,
    body: { choices: { 0: { message: { content: 'VERDICT: PASS' } } } },
  });
  assert.equal(await askHttp(provider(server), question()), 'VERDICT: PASS');
});

test('what goes wrong over HTTP is said without the key', async (t) => {
  const server = await replyServer(t);
  const ask = (...replies: typeof server.replies) => {
    server.replies.push(...replies);
    return askHttp(provider(server), question());
  };
  const now = { 'retry-after': '0.01' };
  await assert.rejects(
    ask({ status: 401, body: 'sk-1' }),
    /refused the key \(HTTP 401\)\. Check the value of K/,
  );
  await assert.rejects(ask({ status: 403, body: '' }), /HTTP 403/);
  await assert.rejects(
    ask({ status: 404, body: '' }),
    /answered 404\. Check baseUrl and that the model "m"/,
  );
  await assert.rejects(
    ask(
      { status: 500, headers: now, body: '' },
      { status: 502, headers: now, body: `bad sk-1 ${'y'.repeat(300)}` },
    ),
    (error: unknown) =>
      error instanceof Error &&
      error.message.includes('HTTP 502: bad *** ') &&
      !error.message.includes('sk-1') &&
      error.message.length < 260,
  );
  await assert.rejects(ask({ status: 200, body: 'sk-1 oops' }), /not JSON: \*\*\* oops$/);
  await assert.rejects(ask({ status: 200, body: 'null' }), /without any text/);
  await assert.rejects(ask(server.reply('  ')), /without any text/);
  assert.equal(server.requests.length, 8);
  server.replies.push({ status: 429, headers: now, body: '' });
  assert.match(await askHttp(provider(server), question()), /VERDICT: PASS/);
});

test('the key is hidden before the reply is cut, so no part of it shows at the cut', async (t) => {
  const server = await replyServer(t);
  const key = 'sk-0123456789abcdef';
  const ask = (reply: (typeof server.replies)[number]) => {
    server.replies.push(reply);
    return askHttp(provider(server), question({ K: key }));
  };
  const hidden = (error: unknown) =>
    error instanceof Error && error.message.includes('***') && !error.message.includes('sk-');
  await assert.rejects(ask({ status: 400, body: `${'x'.repeat(190)}${key}tail` }), hidden);
  await assert.rejects(ask({ status: 200, body: `${'x'.repeat(90)}${key}tail` }), hidden);
});

test('a provider that sets its own authorization is obeyed', async (t) => {
  const server = await replyServer(t);
  await askHttp(provider(server, { headers: { authorization: 'Token own' } }), question());
  assert.equal(server.requests[0]?.headers.authorization, 'Token own');
});

test('the time limit covers the reply, not only its first line', { timeout: 10000 }, async (t) => {
  const server = await replyServer(t);
  server.server.removeAllListeners('request');
  server.server.on('request', (request, response) => {
    response.writeHead(200);
    response.write('{"choices":');
  });
  t.after(() => server.server.closeAllConnections());
  await assert.rejects(
    askHttp(provider(server, { timeoutMs: 300 }), question()),
    /did not answer within 1 second/,
  );
});

test('a redirect is not followed, so the brief and the key go nowhere else', async (t) => {
  const server = await replyServer(t);
  const other = await replyServer(t);
  server.replies.push({
    status: 307,
    headers: { location: `${other.url}/chat/completions` },
    body: '',
  });
  await assert.rejects(askHttp(provider(server), question()), /cannot reach/);
  assert.equal(other.requests.length, 0);
});

test('a server that does not answer, or cannot be reached', async (t) => {
  const server = await replyServer(t);
  server.server.removeAllListeners('request');
  t.after(() => server.server.closeAllConnections());
  await assert.rejects(
    askHttp(provider(server, { timeoutMs: 200 }), question()),
    /did not answer within 1 second/,
  );
  await assert.rejects(
    askHttp(provider({ url: 'http://127.0.0.1:1/v1' }), question()),
    /cannot reach 127\.0\.0\.1:1 \(.+\)\. Is it running\?/,
  );
});

test('the end of a long stream is kept', () => {
  const kept = tail(5);
  for (const chunk of 'abcdefghij'.repeat(20)) kept.add(chunk);
  assert.equal(kept.text(), 'fghij');
});

const script = (t: TestContext, body: string) => {
  const root = tempProject(t);
  const path = join(root, 'tool');
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return { root, path };
};
const command = (args: string[], more: Partial<CommandProvider> = {}): CommandProvider => ({
  kind: 'command',
  command: ['tool', ...args],
  timeoutMs: 5000,
  maxChars: 1000,
  ...more,
});
const posix = process.platform === 'win32' ? { skip: 'uses a shell script as the tool' } : {};

test('a program is given the model, the reply file and the brief', posix, async (t) => {
  const { root, path } = script(t, 'cat > seen; echo "$@" > args; echo VERDICT: PASS');
  const program = { name: 'tool', path, provider: command(['{model}', '{model}', 'plain']) };
  const { reply, changed } = await askCommand(root, program, {
    model: 'm1',
    brief: 'b {model} {out}',
    env: process.env,
  });
  assert.equal(reply, 'VERDICT: PASS\n');
  assert.equal(changed, false, 'not a git project');
  assert.equal(readFileSync(join(root, 'seen'), 'utf8'), 'b {model} {out}');
  assert.equal(readFileSync(join(root, 'args'), 'utf8'), 'm1 m1 plain\n');
  const byArg = { ...program, provider: command(['{prompt}'], { input: 'arg' }) };
  await askCommand(root, byArg, { model: 'm', brief: 'as {model}', env: process.env });
  assert.equal(readFileSync(join(root, 'seen'), 'utf8'), '');
  assert.equal(readFileSync(join(root, 'args'), 'utf8'), 'as {model}\n');
});

test(
  'the reply file wins, changes are noticed, and the folder for it is removed',
  posix,
  async (t) => {
    const { root: beside, path } = script(
      t,
      'echo from file > "$1"; dirname "$1" > "$0.folder"; echo from stdout; echo x > written',
    );
    const root = gitProject(t);
    const answer = await askCommand(
      root,
      { name: 'tool', path, provider: command(['{out}']) },
      { model: 'm', brief: '', env: process.env },
    );
    assert.deepEqual(answer, { reply: 'from file\n', changed: true });
    // Its own folder, not a count of all of them: other tests make such folders at the same time.
    const folder = readFileSync(join(beside, 'tool.folder'), 'utf8').trim();
    assert.match(folder, /phaseproof-out-/);
    assert.equal(existsSync(folder), false);
  },
);

test('a program that fails, says nothing, is late or is gone', posix, async (t) => {
  const asked = (body: string, more?: Partial<CommandProvider>) => {
    const { root, path } = script(t, body);
    return askCommand(
      root,
      { name: 'tool', path, provider: command([], more) },
      { model: 'm', brief: '', env: process.env },
    );
  };
  await assert.rejects(
    asked('printf "a\\nb\\nc\\nd\\n" >&2; exit 3'),
    /tool exited with code 3: b \| c \| d$/,
  );
  await assert.rejects(asked('true'), /finished without any text/);
  await assert.rejects(
    asked('sleep 30', { timeoutMs: 200 }),
    /did not finish within 1 second and was stopped/,
  );
  await assert.rejects(
    askCommand(
      '.',
      { name: 'tool', path: '/nowhere', provider: command([]) },
      { model: 'm', brief: '', env: {} },
    ),
    /\/nowhere, where tool was allowed, is gone/,
  );
  await assert.rejects(
    run({ path: '/nowhere', args: [], cwd: '.', env: {}, input: '', timeoutMs: 1000 }),
    /ENOENT/,
  );
});

test('a late program is stopped, not only given up on', posix, async (t) => {
  const { root, path } = script(t, 'sleep 1; echo x > survived');
  const done = await run({
    path,
    args: [],
    cwd: root,
    env: process.env,
    input: '',
    timeoutMs: 100,
  });
  assert.equal(done.isLate, true);
  await new Promise((later) => setTimeout(later, 1500));
  assert.equal(existsSync(join(root, 'survived')), false);
});

test('a program may leave its input unread', posix, async (t) => {
  const { root, path } = script(t, 'exit 0');
  const done = await run({
    path,
    args: [],
    cwd: root,
    env: process.env,
    input: 'x'.repeat(4_000_000),
    timeoutMs: 5000,
  });
  assert.deepEqual([done.code, done.isLate], [0, false]);
});

test('one lock at a time, and a dead process does not keep it', (t) => {
  const root = tempProject(t);
  const file = join(root, '.phaseproof/runs/outside-reviews.lock');
  const release = takeLock(root);
  assert.equal(readFileSync(file, 'utf8'), String(process.pid));
  assert.throws(() => takeLock(root), new RegExp(`already running \\(process ${process.pid}\\)`));
  release();
  assert.equal(existsSync(file), false);
  for (const stale of ['junk', '0', '-1', '999999999']) {
    put(root, '.phaseproof/runs/outside-reviews.lock', stale);
    takeLock(root)();
  }
});
