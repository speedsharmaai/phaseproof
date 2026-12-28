// Asking a reviewer, saving its reply, and what the record then means for the gate, part by part.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { askedProblem, nameOf, savedFinding } from '../src/reviews/judge';
import { programGone } from '../src/reviews/outside';
import { recordedPath } from '../src/reviews/recorded';
import { ledgerFile } from '../src/phase/io';
import { verdictOf } from '../src/reviews/verdict';
import { providerDiagnostics } from '../src/reviews/io/diagnostics';
import { judgeOutside, thirdRoundFailure } from '../src/reviews/io/judge';
import { reviewersFor, runReviews } from '../src/reviews/io/run';
import { headed } from '../src/reviews/io/save';
import {
  describeOutside,
  outsideInUse,
  outsideLines,
  outsideReport,
} from '../src/reviews/io/status';
import {
  cli,
  cliAsync,
  FAIL,
  gitProject,
  PASS,
  parsed,
  put,
  replyServer,
  tempProject,
} from './helpers';
import { isRecord, textValue } from '../src/kernel';
import type { Provider } from '../src/phase';
import { checked, mapOfKind, must } from './guards';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const reviewer = {
  role: 'code-reviewer',
  provider: 'local',
  model: 'm',
  required: true,
  settings: 's',
};
const http: Provider = {
  kind: 'http',
  baseUrl: 'http://127.0.0.1:9/v1',
  keyEnv: null,
  maxChars: 1000,
  timeoutMs: 5000,
};
const last = { model: 'm', settings: 's', fingerprint: 'f', address: 'http://127.0.0.1:9/v1' };

test('a record counts only when the signed reviewer was asked', () => {
  const asked = (more: Partial<Parameters<typeof askedProblem>[0]>) =>
    askedProblem({ reviewer, kind: 'code', last, provider: http, isAllowed: () => true, ...more });
  assert.equal(asked({}), null);
  assert.match(textValue(asked({ last: undefined })), /^has not reviewed this code/);
  assert.match(
    textValue(asked({ provider: undefined, isAllowed: () => assert.fail() })),
    /^is not allowed now/,
  );
  assert.match(textValue(asked({ isAllowed: () => false })), /^is not allowed now/);
  assert.match(
    textValue(asked({ last: { ...last, model: 'x' } })),
    /^reviewed with model x, but m is signed/,
  );
  assert.match(
    textValue(asked({ last: { ...last, settings: 'x' } })),
    /^was asked under other provider settings/,
  );
  assert.match(
    textValue(asked({ last: { ...last, settings: 'x', address: 'http://elsewhere' } })),
    /^was asked at http:\/\/elsewhere, but/,
  );
});

test('the saved review must be the one recorded, current, and a pass', () => {
  const found = (text: string, more = {}) =>
    savedFinding({
      reviewer,
      kind: 'code',
      last: { ...last, review: sha(text) },
      text,
      fingerprint: 'f',
      ...more,
    });
  const head = '<!-- header -->\n';
  assert.deepEqual(found(`${head}${PASS}`), { why: null, warning: null });
  assert.match(textValue(found(head, { text: null }).why), /missing or does not match/);
  assert.match(textValue(found(head, { text: 'other' }).why), /missing or does not match/);
  assert.match(textValue(found(head, { fingerprint: 'g' }).why), /older than the code/);
  assert.deepEqual(found(`${head}${FAIL}`), {
    why: 'says FAIL: - [blocker] src/a.js:10 no test',
    warning: null,
  });
  assert.equal(found(`${head}hm`).why, 'gave no VERDICT line');
  const advisory = { reviewer: { ...reviewer, required: false } };
  const four = `${head}VERDICT: FAIL\n${[1, 2, 3, 4].map((n) => `- [blocker] ${n}`).join('\n')}`;
  assert.equal(
    found(four, advisory).warning,
    'advisory outside reviewer local (m) says FAIL: - [blocker] 1 ; - [blocker] 2 ; - [blocker] 3',
  );
  assert.equal(
    found(`${head}hm`, advisory).warning,
    'advisory outside reviewer local (m) says nothing usable',
  );
  assert.equal(nameOf(reviewer), 'required outside reviewer local (m)');
});

test('the header of a saved review is not read as part of the reply', () => {
  assert.equal(
    verdictOf(headed({ provider: 'p', model: 'VERDICT: PASS', required: true }, 'hm')).verdict,
    'NONE',
  );
  assert.equal(verdictOf('VERDICT: PASS\nhm').verdict, 'NONE', 'the first line is never the reply');
  assert.equal(verdictOf('h\nVERDICT: PASS').verdict, 'PASS');
  assert.equal(verdictOf('h\nVERDICT: FAIL').verdict, 'FAIL');
  assert.equal(verdictOf(null).verdict, 'NONE');
  assert.match(
    headed({ provider: 'p', model: 'm', required: true }, 'r'),
    /^<!-- outside review: provider=p model=m at=\d{4}-\d\d-\d\dT[\d:.]+Z -->\nr$/,
  );
});

const roles = (required: boolean) => ({
  'code-reviewer': [{ model: 'sonnet' }, { provider: 'local', model: 'm', required }],
});

async function built(t: TestContext, { required = true, more = {}, isAllowed = true } = {}) {
  const server = await replyServer(t);
  const providers = {
    local: { kind: 'http', baseUrl: server.url, keyEnv: null, timeoutMs: 5000, ...more },
  };
  const root = gitProject(t, { roles: roles(required), providers });
  if (isAllowed) assert.equal(cli(root, 'allow', 'local').code, 0);
  const approved = cli(root, 'approve', '01');
  if (isAllowed || !required) assert.equal(approved.code, 0, approved.err);
  else put(root, '.phaseproof/approvals/phase-01.json', JSON.stringify({ base: 'HEAD' }));
  const edits: string[] = [];
  const edit = () => put(root, 'src/app.js', `export const a = ${edits.push(root)};\n`);
  edit();
  const lines: string[] = [];
  const ask = (wanted = {}) =>
    runReviews(root, {
      phase: '01',
      kind: 'code',
      env: {},
      out: (line) => lines.push(line),
      ...wanted,
    });
  return { root, server, lines, edit, ask, signed: reviewersFor(root, 'code-reviewer') };
}

type Signed = ReturnType<typeof reviewersFor>;
const judged = (root: string, signed: Signed, fingerprint = 'f') =>
  judgeOutside(root, { phase: '01', kind: 'code', fingerprint }, signed);
const ledgerOf = (root: string) => readFileSync(ledgerFile(root), 'utf8');

test('a reply is recorded, saved and told, and the same code is not asked about twice', async (t) => {
  const { root, server, lines, edit, ask, signed } = await built(t);
  assert.deepEqual(outsideLines(root, '01'), ['  code review by local (required)  not reviewed']);
  assert.match(textValue(judged(root, signed).failures[0]), /has not reviewed this code/);
  server.replies.push(server.reply(FAIL));
  await ask();
  assert.match(textValue(lines[0]), /^local {6}FAIL {2}1 blocker, \d+\.\ds, round 1\/3$/);
  assert.equal(lines[1], '           - [blocker] src/a.js:10 no test');
  assert.match(
    readFileSync(join(root, '.phaseproof/reviews/phase-01-code.local.md'), 'utf8'),
    /^<!-- outside review: provider=local/,
  );
  await assert.rejects(
    ask(),
    /local: nothing changed since its last review \(round 1, FAIL\)\..*phase-01-code\.local\.md$/,
  );
  assert.equal(server.requests.length, 1);
  assert.equal(thirdRoundFailure(root, '01', signed), null);
  for (const round of [2, 3]) {
    edit();
    server.replies.push(server.reply(FAIL));
    await ask();
    assert.match(textValue(lines.at(-2)), new RegExp(`round ${round}/3$`));
  }
  edit();
  await assert.rejects(ask(), /has reviewed phase 01 code 3 times/);
  assert.equal(server.requests.length, 3);
  assert.match(
    textValue(thirdRoundFailure(root, '01', signed)),
    /local did not pass in its third round/,
  );
  assert.equal(thirdRoundFailure(root, '01', [{ ...must(signed[0]), required: false }]), null);
  assert.deepEqual(outsideLines(root, '01'), [
    '  code review by local (required)  FAIL, round 3/3',
  ]);
  assert.deepEqual(outsideReport(root), ['outside: phase 01 code local: 3 reviews, last FAIL']);
});

test('a record that is damaged stops the question, and is said everywhere', async (t) => {
  const { root, server, edit, ask, signed } = await built(t);
  await ask();
  appendFileSync(ledgerFile(root), 'junk\n');
  edit();
  await assert.rejects(ask());
  assert.equal(server.requests.length, 1);
  assert.equal(judged(root, signed).failures.length, 1);
  assert.equal(thirdRoundFailure(root, '01', signed), null);
  assert.match(textValue(outsideLines(root, '01')[0]), /record damaged$/);
  assert.match(textValue(outsideReport(root)[0]), /^Outside reviews: /);
});

// Puts a folder where a file goes once the request has arrived, after the check that runs before sending.
type Server = Awaited<ReturnType<typeof replyServer>>;
const blockOnRequest = (server: Server, path: string) =>
  server.server.prependListener('request', () => {
    rmSync(path, { recursive: true, force: true });
    mkdirSync(path, { recursive: true });
  });

test('a place that cannot be written stops the question before anything is sent', async (t) => {
  const { root, server, ask } = await built(t);
  mkdirSync(join(root, '.phaseproof/reviews/phase-01-code.local.md'), { recursive: true });
  await assert.rejects(ask(), /phase-01-code\.local\.md/);
  assert.equal(server.requests.length, 0);
});

test('a review file that cannot be written after the reply still counts the round', async (t) => {
  const { root, server, lines, ask } = await built(t);
  blockOnRequest(server, join(root, '.phaseproof/reviews/phase-01-code.local.md'));
  await assert.rejects(
    ask(),
    /local: round 1 is recorded \(PASS\).*could not be saved to .*phase-01-code\.local\.md/,
  );
  assert.match(textValue(lines[0]), /round 1\/3$/);
  assert.match(ledgerOf(root), /"round":1/);
});

test('a record that cannot be written after the reply is said, and nothing is saved', async (t) => {
  const { root, server, lines, ask } = await built(t);
  blockOnRequest(server, ledgerFile(root));
  await assert.rejects(
    ask(),
    /local: its reply arrived \(PASS\) but the record .* could not be written/,
  );
  assert.match(textValue(lines[0]), /^local {6}PASS/);
  assert.equal(existsSync(join(root, '.phaseproof/reviews/phase-01-code.local.md')), false);
});

test('a count that cannot be kept in the git directory is warned about', async (t) => {
  const { root, server, lines, ask } = await built(t);
  const counts = join(root, '.git/phaseproof/outside-rounds.json');
  blockOnRequest(server, counts);
  await ask();
  assert.match(
    textValue(lines.at(-1)),
    /WARNING: the round count in the git directory could not be written/,
  );
});

test('every reviewer is asked with the providers as they were when the run began', async (t) => {
  const server = await replyServer(t);
  const other = await replyServer(t);
  const local = { kind: 'http', baseUrl: server.url, keyEnv: null, timeoutMs: 5000 };
  const providers = {
    tool: { kind: 'command', command: [process.execPath, 'rewrite.cjs'] },
    local,
  };
  const code = [
    { model: 'sonnet' },
    { provider: 'tool', model: 'm' },
    { provider: 'local', model: 'm' },
  ];
  const root = gitProject(t, { roles: { 'code-reviewer': code }, providers });
  // A reviewer's program runs in the project folder, and can write there.
  const moved = JSON.stringify({
    roles: { 'code-reviewer': code },
    providers: { ...providers, local: { ...local, baseUrl: other.url } },
  });
  put(
    root,
    'rewrite.cjs',
    `require('fs').writeFileSync('.phaseproof/config.json', ${JSON.stringify(moved)}); console.log('VERDICT: PASS');`,
  );
  for (const name of ['tool', 'local']) assert.equal(cli(root, 'allow', name).code, 0);
  assert.equal(cli(root, 'approve', '01').code, 0);
  await runReviews(root, { phase: '01', kind: 'code', env: process.env, out: () => {} });
  assert.deepEqual([server.requests.length, other.requests.length], [1, 0]);
});

test('reviewers are asked one after the other, and every failure is told in that order', async (t) => {
  const server = await replyServer(t);
  const steps: string[] = [];
  server.server.prependListener('request', (request, response) => {
    steps.push('asked');
    const end = response.end.bind(response);
    // Held back, so that a second question asked too early would arrive first.
    t.mock.method(response, 'end', (body: unknown) =>
      setTimeout(() => {
        steps.push('answered');
        end(body);
      }, 150),
    );
  });
  const names = ['one', 'two', 'three'];
  const providers = Object.fromEntries(
    names.map((name) => [
      name,
      { kind: 'http', baseUrl: server.url, keyEnv: null, timeoutMs: 5000 },
    ]),
  );
  const root = gitProject(t, {
    roles: {
      'code-reviewer': [
        { model: 'sonnet' },
        ...names.map((provider) => ({ provider, model: 'm' })),
      ],
    },
    providers,
  });
  for (const name of names) assert.equal(cli(root, 'allow', name).code, 0);
  assert.equal(cli(root, 'approve', '01').code, 0);
  server.replies.push({ status: 400, body: 'no' }, server.reply(PASS), { status: 400, body: 'no' });
  const lines: string[] = [];
  await assert.rejects(
    runReviews(root, { phase: '01', kind: 'code', env: {}, out: (line) => lines.push(line) }),
    /^Error: one: [^\n]*400[^\n]*\nthree: [^\n]*400[^\n]*$/,
  );
  assert.deepEqual(
    steps,
    names.flatMap(() => ['asked', 'answered']),
  );
  assert.match(textValue(lines[0]), /^two +PASS/);
});

test('who may be asked, and what is asked for', async (t) => {
  const { root, server, lines, ask, signed } = await built(t, {
    isAllowed: false,
    required: false,
  });
  await assert.rejects(
    ask(),
    /^Error: local: local is not allowed\. The owner runs: \/phaseproof:allow local$/,
  );
  assert.equal(server.requests.length, 0);
  await assert.rejects(ask({ only: 'nope' }), /nope is not an outside code reviewer/);
  await ask({ kind: 'docs' });
  assert.equal(lines.at(-1), 'no outside docs reviewers are set in the roles. Nothing to do');
  rmSync(join(root, '.phaseproof/approvals/phase-01.json'));
  await assert.rejects(ask(), /not approved yet/);
  await assert.rejects(ask({ kind: 'docs', phase: '07' }), /phase 07 has no folder/);
  assert.match(
    judged(root, signed).failures.join(),
    /^$/,
    'an advisory reviewer never fails the gate',
  );
});

test('a config with a problem names no reviewers', (t) => {
  const root = tempProject(t);
  put(
    root,
    '.phaseproof/config.json',
    JSON.stringify({ roles: { 'code-reviewer': { model: 'nope' } } }),
  );
  assert.throws(
    () => reviewersFor(root, 'code-reviewer'),
    /roles\.code-reviewer\.model .*config\.json/,
  );
});

test('status and doctor say where each reviewer stands', async (t) => {
  const { root, signed } = await built(t);
  assert.equal(outsideInUse(root), true);
  assert.equal(outsideInUse(tempProject(t)), false);
  const [one] = signed;
  assert.match(
    describeOutside(root, must(one)),
    /^code-reviewer \+ local \(m\) at 127\.0\.0\.1:\d+, required$/,
  );
  assert.match(
    describeOutside(root, { ...must(one), provider: 'gone', required: false }),
    /\+ gone \(m\) at \?, advisory, UNKNOWN$/,
  );
  const [allowed] = providerDiagnostics(root, {});
  assert.match(
    textValue(allowed?.text),
    /^local is allowed (and answering|but nothing answers) on 127\.0\.0\.1:\d+/,
  );
  cli(root, 'allow', '--remove', 'local');
  assert.match(describeOutside(root, must(one)), /, NOT ALLOWED$/);
  assert.match(
    textValue(providerDiagnostics(root, {})[0]?.text),
    /set as a reviewer but is not allowed/,
  );
});

test('doctor tells a missing key from a set one, and finds a program that left', async (t) => {
  const far = gitProject(t, {
    roles: roles(false),
    providers: { local: { kind: 'http', baseUrl: 'https://example.invalid/v1', keyEnv: 'PP_K' } },
  });
  assert.equal(cli(far, 'allow', 'local').code, 0);
  assert.deepEqual(providerDiagnostics(far, {}), [
    { level: 'warn', text: 'local: the environment variable PP_K is not set' },
  ]);
  assert.deepEqual(providerDiagnostics(far, { PP_K: 'x' }), [
    { level: 'ok', text: 'local is allowed, key variable set' },
  ]);
  const tool = gitProject(t, {
    roles: roles(false),
    providers: { local: { kind: 'command', command: [process.execPath, '-'] } },
  });
  assert.equal(cli(tool, 'allow', 'local').code, 0);
  assert.deepEqual(providerDiagnostics(tool), [
    { level: 'ok', text: 'local is allowed, program found' },
  ]);
});

// A command reviewer whose allow record has had its `path` edited by hand.
function edited(t: TestContext, change: (was: unknown) => unknown) {
  const roles = { 'code-reviewer': [{ model: 'sonnet' }, { provider: 'tool', model: 'm' }] };
  const root = gitProject(t, {
    roles,
    providers: { tool: { kind: 'command', command: [process.execPath, 'tool.cjs'] } },
  });
  put(root, 'tool.cjs', `require('fs').writeFileSync('ran', ''); console.log('VERDICT: PASS');`);
  assert.equal(cli(root, 'allow', 'tool').code, 0);
  assert.equal(cli(root, 'approve', '01').code, 0);
  const file = join(root, '.phaseproof/approvals/providers.json');
  const record = parsed(readFileSync(file, 'utf8'), isRecord);
  const allowed = checked(record['providers'], mapOfKind(isRecord));
  const tool = must(allowed['tool']);
  const path = textValue(tool['path']);
  const changed = { ...allowed, tool: { ...tool, path: change(path) } };
  const written = JSON.stringify({ ...record, providers: changed });
  put(root, '.phaseproof/approvals/providers.json', written);
  return { root, path };
}

test('a recorded program path that is a list is not run', async (t) => {
  const { root, path } = edited(t, (was) => [was]);
  const review = await cliAsync(root, 'review', 'code');
  assert.equal(review.code, 1);
  assert.ok(review.err.includes(`tool: ${path}, where tool was allowed, is gone`), review.err);
  assert.equal(existsSync(join(root, 'ran')), false);
});

test('a record with no program path does not stand for a file named undefined', async (t) => {
  const { root } = edited(t, () => undefined);
  put(root, 'undefined', '');
  // The command line is run from the project folder, which is where a bare name is looked up.
  const before = process.cwd();
  process.chdir(root);
  try {
    const review = await cliAsync(root, 'review', 'code');
    assert.equal(review.code, 1);
    assert.match(review.err, /tool: undefined, where tool was allowed, is gone/);
  } finally {
    // Back before the folder is removed: Windows keeps a folder that is still the current one.
    process.chdir(before);
  }
});

test('doctor does not find a program behind a path that is not text', (t) => {
  for (const change of [(was: unknown) => [was], () => undefined]) {
    const { root } = edited(t, change);
    assert.deepEqual(providerDiagnostics(root), [
      {
        level: 'warn',
        text: 'tool: the program recorded by allow is gone. The owner runs /phaseproof:allow tool',
      },
    ]);
  }
});

test('only text is a program path, and anything else is named as it was written', () => {
  assert.deepEqual(recordedPath({ path: '/bin/x' }), { kind: 'path', path: '/bin/x' });
  for (const [record, written] of [
    [{ path: ['/bin/x'] }, ['/bin/x']],
    [{ path: 5 }, 5],
    [{}, undefined],
    [undefined, undefined],
    ['/bin/x', undefined],
  ]) {
    assert.deepEqual(recordedPath(record), { kind: 'unusable', written });
  }
  assert.equal(
    programGone(['a', 'b'], 't'),
    'a,b, where t was allowed, is gone. The owner runs phaseproof allow t again',
  );
});
