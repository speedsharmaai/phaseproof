import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { respond as post } from '../scripts/post.mjs';
import { judge } from '../scripts/lib/decide.mjs';
import { readLedger } from '../scripts/lib/providers.mjs';
import { resolveRoles, loadRoles, signedRoles } from '../scripts/lib/roles.mjs';
import { configHash, ppPath, readJson, writeJson } from '../scripts/lib/project.mjs';
import { cli, cliAsync, fakeTool, gitProject, PASS, put } from './helpers.mjs';

const HAND = 'VERDICT: PASS\n\n## Findings\n- nothing\n';
const setConfig = (root, patch) => writeJson(ppPath(root, 'config.json'), { ...readJson(ppPath(root, 'config.json'), {}), ...patch });
const review = (root, ...args) => cliAsync(root, 'review', ...args);
const codeFile = (root) => join(root, '.phaseproof/reviews/phase-01-code.md');
let edits = 0;
const edit = (root) => put(root, 'src/app.js', `export const a = ${++edits};\n`);
const sessionSave = (root, text, kind = 'code') => {
  const file = put(root, `.phaseproof/reviews/phase-01-${kind}.md`, text);
  post(JSON.stringify({ cwd: root, tool_name: 'Write', tool_input: { file_path: file } }), root);
};

function fakeProvider(t, name, reply = PASS) {
  const tool = fakeTool(t, reply);
  return { tool, entry: { [name]: { kind: 'command', command: tool.command, input: 'stdin' } } };
}

async function codexProject(t) {
  const { tool, entry } = fakeProvider(t, 'claude');
  const root = gitProject(t, { providers: entry });
  put(root, '.phaseproof/approvals/hosts.json', JSON.stringify({ hosts: { codex: { files: [] } } }));
  assert.equal(cli(root, 'allow', 'claude').code, 0);
  const docs = await review(root, 'docs');
  assert.equal(docs.code, 0, docs.err);
  const a = cli(root, 'approve', '01');
  assert.equal(a.code, 0, a.err);
  edit(root);
  return { root, tool };
}

test('outside Claude Code, review code writes phase-01-code.md and its record, and the gate passes with it', async (t) => {
  const { root } = await codexProject(t);
  const r = await review(root, 'code');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /claude\s+PASS\s+0 blockers/);
  const saved = readFileSync(codeFile(root), 'utf8');
  assert.match(saved.split('\n')[0], /^<!-- outside review: provider=claude model=opus /);
  const entry = readLedger(root).entries.filter((e) => e.slot === 'first' && e.kind === 'code').at(-1);
  assert.equal(entry.provider, 'first:claude');
  assert.equal(entry.verdict, 'PASS');
  assert.ok(entry.review && entry.fingerprint);
  const g = cli(root, 'gate', '01');
  assert.equal(g.code, 0, g.err);
  assert.match(g.out, /phase 01 gate: PASS/);
});

test('the docs review is fetched too, and approve takes a hand-written one only in a project with no other host', async (t) => {
  const { root } = await codexProject(t);
  assert.match(readFileSync(join(root, '.phaseproof/reviews/phase-01-docs.md'), 'utf8'), /^<!-- outside review/);
  const plain = gitProject(t);
  assert.equal(cli(plain, 'approve', '01').code, 0);
  const hosted = gitProject(t);
  put(hosted, '.phaseproof/approvals/hosts.json', JSON.stringify({ hosts: { codex: { files: [] } } }));
  const refused = cli(hosted, 'approve', '01');
  assert.equal(refused.code, 1);
  assert.match(refused.err, /docs review for phase 01: it was not fetched by phaseproof/);
});

test('with the Codex host installed a hand-written review with no record is refused, and in a Claude Code only project it gets the 0.9 warning', async (t) => {
  const { root } = await codexProject(t);
  put(root, '.phaseproof/reviews/phase-01-code.md', HAND);
  const refused = cli(root, 'gate', '01');
  assert.equal(refused.code, 1);
  assert.match(refused.err, /not fetched by phaseproof/);
  assert.equal(existsSync(join(root, '.phaseproof/gates/phase-01.json')), false);

  const plain = gitProject(t);
  cli(plain, 'approve', '01');
  edit(plain);
  put(plain, '.phaseproof/reviews/phase-01-code.md', HAND);
  const g = cli(plain, 'gate', '01');
  assert.equal(g.code, 0, g.err);
  assert.match(g.out, /there is no record of the code it saw/);
});

test('a fetched review edited by one character is refused', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  writeFileSync(codeFile(root), readFileSync(codeFile(root), 'utf8').replace('minor', 'minoR'));
  assert.match(cli(root, 'gate', '01').err, /not fetched by phaseproof/);
});

test('a code edit after the review is refused with the reason, and a new review makes the honest twin pass', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  edit(root);
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /code changed after the code review/);
  assert.equal((await review(root, 'code')).code, 0);
  assert.equal(cli(root, 'gate', '01').code, 0);
});

test('a changed scope after the docs review is refused at approve with the reason', async (t) => {
  const { root } = await codexProject(t);
  cli(root, 'approve', '01');
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n\n**Goal:** log out\n');
  const r = cli(root, 'approve', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /docs changed after the docs review|scope changed/);
});

test('a record deleted, truncated or replaced makes the fetched review count for nothing', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  const file = ppPath(root, 'runs', 'outside-reviews.jsonl');
  const original = readFileSync(file, 'utf8');
  for (const damage of ['', original.split('\n').slice(0, 1).join('\n') + '\n', '{}\n']) {
    writeFileSync(file, damage);
    const r = cli(root, 'gate', '01');
    assert.equal(r.code, 1, damage);
    assert.match(r.err, /record of outside reviews was changed|not fetched/);
  }
  rmSync(file);
  assert.equal(cli(root, 'gate', '01').code, 1);
  writeFileSync(file, original);
  assert.equal(cli(root, 'gate', '01').code, 0);
});

test('a session that saves the review is accepted with no provider named, and a fetched review it overwrote is judged by the file on disk', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  sessionSave(root, PASS);
  assert.equal(readJson(ppPath(root, 'runs', 'phase-01-code-review.json')).review.length, 64);
  const g = cli(root, 'gate', '01');
  assert.equal(g.code, 0, g.err);
  edit(root);
  assert.match(cli(root, 'gate', '01').err, /code changed after the code review/);

  const stale = await codexProject(t);
  await review(stale.root, 'code');
  sessionSave(stale.root, PASS);
  writeFileSync(codeFile(stale.root), PASS.replace('typo', 'typO'));
  assert.match(cli(stale.root, 'gate', '01').err, /not fetched by phaseproof/);
});

test('inside Claude Code with no provider named, a review saved by the session is accepted as in 0.9', (t) => {
  const root = gitProject(t);
  cli(root, 'approve', '01');
  edit(root);
  sessionSave(root, PASS);
  const g = cli(root, 'gate', '01');
  assert.equal(g.code, 0, g.err);
  assert.ok(!/there is no record/.test(g.out));
  assert.equal(existsSync(ppPath(root, 'runs', 'phase-01-docs-review.json')), false, 'no docs record is written without another host');
});

test('in a project with another host, a session saving the docs review is a record the gate accepts', (t) => {
  const root = gitProject(t);
  put(root, '.phaseproof/approvals/hosts.json', JSON.stringify({ hosts: { codex: { files: [] } } }));
  sessionSave(root, PASS, 'docs');
  assert.equal(cli(root, 'approve', '01').code, 0);
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n\n**Goal:** changed\n');
  assert.match(cli(root, 'approve', '01').err, /docs changed after the docs review|scope changed/);
});

test('the first entry names a provider only with fetch true, and the choice is signed', (t) => {
  const key = (raw, known = ['ollama']) => resolveRoles({ 'code-reviewer': raw }, known).problems.map((p) => p.key);
  assert.deepEqual(key([{ provider: 'ollama', model: 'm', fetch: true }]), []);
  assert.deepEqual(key([{ provider: 'ollama', model: 'opus' }]), ['roles.code-reviewer.0.provider']);
  assert.deepEqual(key([{ provider: 'nope', model: 'm', fetch: true }]), ['roles.code-reviewer.0.provider']);
  assert.deepEqual(key([{ provider: 'ollama', fetch: true }]), ['roles.code-reviewer.0.model']);
  assert.deepEqual(key([{ provider: 'ollama', model: 'm', fetch: true, effort: 'high' }]), ['roles.code-reviewer.0.effort']);
  assert.deepEqual(resolveRoles({ builder: { provider: 'ollama', model: 'm', fetch: true } }, ['ollama']).problems.map((p) => p.key), ['roles.builder.provider']);
  const root = gitProject(t);
  setConfig(root, { roles: { 'code-reviewer': [{ provider: 'ollama', model: 'a', fetch: true }] } });
  const first = configHash(root);
  setConfig(root, { roles: { 'code-reviewer': [{ provider: 'ollama', model: 'b', fetch: true }] } });
  assert.notEqual(configHash(root), first);
  assert.deepEqual(signedRoles(loadRoles(root).table).find(([n]) => n === 'code-reviewer').at(-1).slice(0, 2), ['ollama', 'b']);
});

test('when the first entry names a provider, the script fetches everywhere and the session cannot save the file', async (t) => {
  const { tool, entry } = fakeProvider(t, 'ollama');
  const root = gitProject(t, { providers: entry, roles: { 'doc-reviewer': [{ provider: 'ollama', model: 'm', fetch: true }], 'code-reviewer': [{ provider: 'ollama', model: 'm', fetch: true }] } });
  assert.equal(judge({ root, write: [join(root, '.phaseproof/reviews/phase-01-docs.md')] }).allow, false);
  assert.equal(judge({ root, write: [join(root, '.phaseproof/reviews/phase-01-code.md')] }).allow, false);
  assert.equal(judge({ root, write: [join(root, '.phaseproof/reviews/phase-01-design.md')] }).allow, true);
  assert.match(cli(root, 'approve', '01').err, /not fetched by phaseproof/);
  assert.equal(cli(root, 'allow', 'ollama').code, 0);
  assert.equal((await review(root, 'docs')).code, 0);
  assert.equal(cli(root, 'approve', '01').code, 0);
  edit(root);
  assert.equal((await review(root, 'code')).code, 0);
  assert.match(tool.brief(), /Phase 01, code review/);
  assert.equal(cli(root, 'gate', '01').code, 0);
  sessionSave(root, PASS);
  assert.match(cli(root, 'gate', '01').err, /not fetched by phaseproof/);
});

test('--outside-only skips the first review and grants nothing', async (t) => {
  const { root } = await codexProject(t);
  const r = await review(root, 'code', '--outside-only');
  assert.equal(r.code, 0);
  assert.match(r.out, /no outside code reviewers are set/);
  assert.equal(existsSync(codeFile(root)), false);
});

test('rounds, block and the history treat a fetched first review like any first review', async (t) => {
  const { root, tool } = await codexProject(t);
  tool.say('VERDICT: FAIL\n\n## Findings\n- [blocker] src/app.js:1 wrong\n');
  const first = await review(root, 'code');
  assert.match(first.out, /claude\s+FAIL\s+1 blocker.*round 1\/3/);
  const b = cli(root, 'block', '01');
  assert.equal(b.code, 0, b.err);
  assert.match(b.out, /phase 01 blocked: verdict is FAIL/);
  const same = await review(root, 'code');
  assert.match(same.err, /nothing changed since its last review/);
  for (let i = 0; i < 2; i++) {
    edit(root);
    assert.equal((await review(root, 'code')).code, 0);
  }
  edit(root);
  assert.match((await review(root, 'code')).err, /reviewed phase 01 code 3 times/);
  const history = readFileSync(ppPath(root, 'runs', 'reviews.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(history.filter((h) => h.kind === 'code').map((h) => h.verdict), ['FAIL', 'FAIL', 'FAIL']);
  assert.match(cli(root, 'report').out, /outside: phase 01 code first:claude: 3 reviews/);
});

test('a host record deleted after approval makes the gate refuse, and put back it passes', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  const file = ppPath(root, 'approvals', 'hosts.json');
  const original = readFileSync(file, 'utf8');
  for (const damage of [null, '{', '{}']) {
    if (damage === null) rmSync(file);
    else writeFileSync(file, damage);
    const r = cli(root, 'gate', '01');
    assert.equal(r.code, 1, String(damage));
    assert.match(r.err, /hosts\.json/);
  }
  writeFileSync(file, original);
  assert.equal(cli(root, 'gate', '01').code, 0);
});

test('the claude provider exists only where the first review is fetched', (t) => {
  const plain = gitProject(t);
  assert.ok(!/^claude /m.test(cli(plain, 'providers').out));
  assert.match(cli(plain, 'allow', 'claude').err, /claude is not a provider/);
  const hosted = gitProject(t);
  put(hosted, '.phaseproof/approvals/hosts.json', JSON.stringify({ hosts: { codex: { files: [] } } }));
  assert.match(cli(hosted, 'providers').out, /^claude\s+command\s+not allowed.*claude -p --model \{model\}/m);
});
