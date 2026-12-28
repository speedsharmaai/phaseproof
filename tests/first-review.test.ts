import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { respond as post } from '../src/cli/io/post-tool';
import { judge } from '../src/hosts/io';
import { readLedger } from '../src/phase/io';
import { resolveRoles, signedRoles } from '../src/phase';
import { loadRoles } from '../src/phase/io';
import { configHash } from '../src/phase/io';
import { ppPath } from '../src/phase';
import { readJson, writeJson } from '../src/kernel/io';
import {
  cli,
  cliAsync,
  commitAll,
  fakeTool,
  git,
  gitProject,
  isList,
  PASS,
  put,
  tempProject,
  range,
  parsed,
} from './helpers';
import { isRecord, setField, textValue } from '../src/kernel';
import { checked, dig, listOfKind, must } from './guards';

const HAND = 'VERDICT: PASS\n\n## Findings\n- nothing\n';
const setConfig = (root: string, patch: object) =>
  writeJson(ppPath(root, 'config.json'), {
    ...checked(readJson(ppPath(root, 'config.json'), {}), isRecord),
    ...patch,
  });
const review = (root: string, ...args: string[]) => cliAsync(root, 'review', ...args);
const codeFile = (root: string) => join(root, '.phaseproof/reviews/phase-01-code.md');
// Every call writes text the file has not held before.
const edits: string[] = [];
const edit = (root: string) => put(root, 'src/app.js', `export const a = ${edits.push(root)};\n`);
const sessionSave = (root: string, text: string, kind = 'code') => {
  const file = put(root, `.phaseproof/reviews/phase-01-${kind}.md`, text);
  post(JSON.stringify({ cwd: root, tool_name: 'Write', tool_input: { file_path: file } }), root);
};

function fakeProvider(t: TestContext, name: string, reply = PASS) {
  const tool = fakeTool(t, reply);
  return { tool, entry: { [name]: { kind: 'command', command: tool.command, input: 'stdin' } } };
}

async function codexProject(t: TestContext, prep: (root: string) => unknown = () => {}) {
  const { tool, entry } = fakeProvider(t, 'claude');
  const root = gitProject(t, { providers: entry });
  prep(root);
  put(
    root,
    '.phaseproof/approvals/hosts.json',
    JSON.stringify({ hosts: { codex: { files: [] } } }),
  );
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
  assert.match(
    textValue(saved.split('\n')[0]),
    /^<!-- outside review: provider=claude model=opus /,
  );
  const entry = readLedger(root)
    .entries.filter((e) => e['slot'] === 'first' && e['kind'] === 'code')
    .at(-1);
  assert.equal(entry?.['provider'], 'first:claude');
  assert.equal(entry?.['verdict'], 'PASS');
  assert.ok(entry?.['review'] && entry?.['fingerprint']);
  const g = cli(root, 'gate', '01');
  assert.equal(g.code, 0, g.err);
  assert.match(g.out, /phase 01 gate: PASS/);
});

test('the docs review is fetched too, and approve takes a hand-written one only in a project with no other host', async (t) => {
  const { root } = await codexProject(t);
  assert.match(
    readFileSync(join(root, '.phaseproof/reviews/phase-01-docs.md'), 'utf8'),
    /^<!-- outside review/,
  );
  const plain = gitProject(t);
  assert.equal(cli(plain, 'approve', '01').code, 0);
  const hosted = gitProject(t);
  put(
    hosted,
    '.phaseproof/approvals/hosts.json',
    JSON.stringify({ hosts: { codex: { files: [] } } }),
  );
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
  const saw = readJson(ppPath(root, 'runs', 'phase-01-code-review.json'), null);
  assert.equal(textValue(dig(saw, 'review')).length, 64);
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
  assert.equal(
    existsSync(ppPath(root, 'runs', 'phase-01-docs-review.json')),
    false,
    'no docs record is written without another host',
  );
});

test('in a project with another host, a session saving the docs review is a record the gate accepts', (t) => {
  const root = gitProject(t);
  put(
    root,
    '.phaseproof/approvals/hosts.json',
    JSON.stringify({ hosts: { codex: { files: [] } } }),
  );
  sessionSave(root, PASS, 'docs');
  assert.equal(cli(root, 'approve', '01').code, 0);
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n\n**Goal:** changed\n');
  assert.match(cli(root, 'approve', '01').err, /docs changed after the docs review|scope changed/);
});

test('the first entry may name a provider, with a model and nothing else, and the choice is signed', (t) => {
  const key = (raw: unknown, known = ['ollama']) =>
    resolveRoles({ 'code-reviewer': raw }, known).problems.map((p) => p.key);
  assert.deepEqual(key([{ provider: 'ollama', model: 'm' }]), []);
  assert.deepEqual(key([{ provider: 'ollama', model: 'opus' }]), []);
  assert.deepEqual(key([{ provider: 'nope', model: 'm' }]), ['roles.code-reviewer.0.provider']);
  assert.deepEqual(key([{ provider: 'ollama' }]), ['roles.code-reviewer.0.model']);
  assert.deepEqual(key([{ provider: 'ollama', model: 'm', effort: 'high' }]), [
    'roles.code-reviewer.0.effort',
  ]);
  assert.deepEqual(
    resolveRoles({ builder: { provider: 'ollama', model: 'm' } }, ['ollama']).problems.map(
      (p) => p.key,
    ),
    ['roles.builder.provider'],
  );
  const root = gitProject(t);
  setConfig(root, { roles: { 'code-reviewer': [{ provider: 'ollama', model: 'a' }] } });
  const first = configHash(root);
  setConfig(root, { roles: { 'code-reviewer': [{ provider: 'ollama', model: 'b' }] } });
  assert.notEqual(configHash(root), first);
  const signed = checked(signedRoles(loadRoles(root).table), listOfKind(isList));
  const reviewing = must(signed.find(([n]) => n === 'code-reviewer'));
  assert.deepEqual(checked(reviewing.at(-1), isList).slice(0, 2), ['ollama', 'b']);
});

test('when the first entry names a provider, the script fetches everywhere and the session cannot save the file', async (t) => {
  const { tool, entry } = fakeProvider(t, 'ollama');
  const root = gitProject(t, {
    providers: entry,
    roles: {
      'doc-reviewer': [{ provider: 'ollama', model: 'm' }],
      'code-reviewer': [{ provider: 'ollama', model: 'm' }],
    },
  });
  assert.equal(
    judge({ root, write: [join(root, '.phaseproof/reviews/phase-01-docs.md')] }).allow,
    false,
  );
  assert.equal(
    judge({ root, write: [join(root, '.phaseproof/reviews/phase-01-code.md')] }).allow,
    false,
  );
  assert.equal(
    judge({ root, write: [join(root, '.phaseproof/reviews/phase-01-design.md')] }).allow,
    true,
  );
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
  for (const i of range(2)) {
    edit(root);
    assert.equal((await review(root, 'code')).code, 0, `run ${i}`);
  }
  edit(root);
  assert.match((await review(root, 'code')).err, /reviewed phase 01 code 3 times/);
  const history = readFileSync(ppPath(root, 'runs', 'reviews.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => parsed(l, isRecord));
  assert.deepEqual(
    history.filter((h) => h['kind'] === 'code').map((h) => h['verdict']),
    ['FAIL', 'FAIL', 'FAIL'],
  );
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

test('claude is an ordinary built-in provider in every project, and not allowed until the owner allows it', (t) => {
  const plain = gitProject(t);
  assert.match(
    cli(plain, 'providers').out,
    /^claude\s+command\s+not allowed.*claude -p --model \{model\}/m,
  );
  const path = process.env['PATH'];
  setField(process.env, 'PATH', '');
  t.after(() => {
    setField(process.env, 'PATH', path);
  });
  assert.match(cli(plain, 'allow', 'claude').err, /claude was not found on PATH/);
});

test('a fetched first review gets the same drift comparison as a session one: the same names, warnings and refusals', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  edit(root);
  const stale = cli(root, 'gate', '01');
  assert.equal(stale.code, 1);
  assert.match(
    stale.err,
    /code changed after the code review was saved: src\/app\.js\. Review the current code again/,
  );

  const fresh = await codexProject(t);
  await review(fresh.root, 'code');
  put(fresh.root, 'src/new.js', 'export {};\n');
  const warned = cli(fresh.root, 'gate', '01');
  assert.equal(warned.code, 0, warned.err);
  assert.match(warned.out, /untracked file that appeared after the code review: src\/new\.js/);

  const hidden = await codexProject(t, (r) => {
    put(r, 'src/keep.js', 'export const k = 1;\n');
    commitAll(r);
    git(r, 'update-index', '--assume-unchanged', 'src/keep.js');
  });
  await review(hidden.root, 'code');
  put(hidden.root, 'src/keep.js', 'export const k = 2;\n');
  const quiet = cli(hidden.root, 'gate', '01');
  assert.equal(quiet.code, 0, quiet.err);
  assert.match(
    quiet.out,
    /assume-unchanged or skip-worktree are not compared with the review: src\/keep\.js/,
  );
});

test('a fetched code review whose record of what it saw is gone still refuses stale code', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  edit(root);
  rmSync(ppPath(root, 'runs', 'phase-01-code-review.json'));
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /code changed after the code review was saved/);
});

test('roles prints the provider of a first entry that names one, and nothing else changes', (t) => {
  const root = gitProject(t);
  assert.match(cli(root, 'roles').out, /^code-reviewer\s+opus\s+high\s+default$/m);
  setConfig(root, { roles: { 'code-reviewer': [{ provider: 'claude', model: 'opus' }] } });
  assert.match(cli(root, 'roles').out, /^code-reviewer\s+claude opus\s+fetched\s+config$/m);
});

test('asking again about the same code names the review file that exists', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  const again = await review(root, 'code');
  assert.match(again.err, /the saved review is \.phaseproof\/reviews\/phase-01-code\.md$/m);
});

test(
  'allow records the program as found on PATH, so an update that moves the real file does not break it',
  { skip: process.platform === 'win32' ? 'uses shell scripts and links' : false },
  async (t) => {
    const dir = realpathSync(tempProject(t));
    const version = (n: number) => {
      mkdirSync(join(dir, `v${n}`), { recursive: true });
      writeFileSync(
        join(dir, `v${n}`, 'tool'),
        '#!/bin/sh\ncat > /dev/null\nprintf "VERDICT: PASS\\n"\n',
      );
      chmodSync(join(dir, `v${n}`, 'tool'), 0o755);
    };
    version(1);
    mkdirSync(join(dir, 'bin'));
    symlinkSync(join(dir, 'v1', 'tool'), join(dir, 'bin', 'tool'));
    const root = gitProject(t, {
      providers: {
        mytool: { kind: 'command', command: [join(dir, 'bin', 'tool')], input: 'stdin' },
      },
    });
    put(
      root,
      '.phaseproof/approvals/hosts.json',
      JSON.stringify({ hosts: { codex: { files: [] } } }),
    );
    setConfig(root, { roles: { 'doc-reviewer': [{ provider: 'mytool', model: 'm' }] } });
    assert.equal(cli(root, 'allow', 'mytool').code, 0);
    const allowed = readJson(ppPath(root, 'approvals', 'providers.json'), null);
    const record = checked(dig(allowed, 'providers', 'mytool'), isRecord);
    assert.equal(record['path'], join(dir, 'bin', 'tool'));
    assert.equal(record['resolved'], join(dir, 'v1', 'tool'));
    assert.match(cli(root, 'doctor').out, /mytool is allowed, program found$/m);
    rmSync(join(dir, 'v1'), { recursive: true });
    version(2);
    rmSync(join(dir, 'bin', 'tool'));
    symlinkSync(join(dir, 'v2', 'tool'), join(dir, 'bin', 'tool'));
    assert.match(
      cli(root, 'doctor').out,
      /mytool is allowed, program found\. The program behind .* changed since it was allowed \(it was .*v1\/tool, it is now .*v2\/tool\)/,
    );
    const r = await review(root, 'docs');
    assert.equal(r.code, 0, r.err);
  },
);

test('a fetched code review whose record of what it saw was removed is refused, as a session one would be', async (t) => {
  const { root } = await codexProject(t);
  await review(root, 'code');
  rmSync(ppPath(root, 'runs', 'phase-01-code-review.json'));
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /the record of what the fetched review saw is missing or damaged/);
  assert.match(
    r.err,
    /The owner allows the provider again \(phaseproof allow claude\), and then the review is run again/,
  );
  assert.equal((await review(root, 'code')).code, 1, 'nothing changed, so it is not asked again');
});

test('messages name the terminal command, not a Claude Code skill, once another host is installed', async (t) => {
  const plain = gitProject(t);
  setConfig(plain, {
    roles: {
      'code-reviewer': [
        { model: 'sonnet', effort: 'high' },
        { provider: 'ollama', model: 'm', required: true },
      ],
    },
  });
  const slash = cli(plain, 'approve', '01');
  assert.match(slash.err, /\/phaseproof:allow ollama first/);
  const hosted = gitProject(t);
  put(
    hosted,
    '.phaseproof/approvals/hosts.json',
    JSON.stringify({ hosts: { codex: { files: [] } } }),
  );
  setConfig(hosted, {
    roles: {
      'code-reviewer': [
        { model: 'sonnet', effort: 'high' },
        { provider: 'ollama', model: 'm', required: true },
      ],
    },
  });
  sessionSave(hosted, PASS, 'docs');
  const word = cli(hosted, 'approve', '01');
  assert.match(word.err, /phaseproof allow ollama first/);
  assert.doesNotMatch(word.err, /\/phaseproof:/);
  put(plain, '.phaseproof/state.json', '{');
  assert.match(cli(plain, 'doctor').out, /with the Read tool/);
  put(hosted, '.phaseproof/state.json', '{');
  const doctor = cli(hosted, 'doctor').out;
  assert.doesNotMatch(doctor, /Read tool/);
  assert.match(doctor, /open it with an editor/);
});

test('the gate warning keeps its Claude Code wording where only Claude Code is installed', async (t) => {
  const plain = gitProject(t);
  cli(plain, 'approve', '01');
  edit(plain);
  put(plain, '.phaseproof/reviews/phase-01-code.md', HAND);
  assert.match(
    cli(plain, 'gate', '01').out,
    /saved with the Write or Edit tool; a review saved another way/,
  );
  const { root } = await codexProject(t);
  await review(root, 'code');
  sessionSave(root, PASS);
  rmSync(ppPath(root, 'runs', 'phase-01-code-review.json'));
  sessionSave(root, PASS);
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS + '\n');
  assert.doesNotMatch(cli(root, 'gate', '01').err, /Write or Edit tool/);
});
