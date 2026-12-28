import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as antigravity from '../src/hosts/antigravity';
import * as copilot from '../src/hosts/copilot';
import * as gemini from '../src/hosts/gemini';
import { run } from '../src/cli/io/pre-tool';
import { judge } from '../src/hosts/io';
import { formatHosts, hostsTable, LIMITS } from '../src/install';
import { hostProblems } from '../src/install/io';
import { installedHosts } from '../src/phase/io';
import { cli, git, gitProject, parsed, put, tempProject } from './helpers';
import { isRecord, parseJson, textValue } from '../src/kernel';
import { fieldsOf, type Decision } from '../src/hosts/call';
import { checked, isText, listOfKind, reasonOf } from './guards';

const SCRIPT = fileURLToPath(new URL('../scripts/phaseproof.mjs', import.meta.url));
const status = (root: string) => git(root, 'status', '--porcelain');
const HOSTS = ['copilot', 'gemini', 'antigravity'] as const;
const CONFIG = {
  copilot: '.github/hooks/phaseproof.json',
  gemini: '.gemini/settings.json',
  antigravity: '.agents/hooks.json',
};
const owner = (root: string, ...args: string[]) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, encoding: 'utf8' });
const slash = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '');

test('copilot reads camelCase and snake_case messages, arguments as an object or a JSON string', () => {
  const read = (m: object) => fieldsOf(copilot.read(JSON.stringify({ cwd: '/p', ...m })));
  const paths = (m: object) => checked(read(m)['paths'], listOfKind(isText));
  assert.deepEqual(paths({ toolName: 'create', toolArgs: { path: 'src/a.js' } }).map(slash), [
    '/p/src/a.js',
  ]);
  assert.equal(paths({ toolName: 'edit', toolArgs: '{"path":"/x/b.js"}' }).length, 1);
  assert.equal(read({ tool_name: 'edit', tool_input: { path: '/x/b.js' } })['tool'], 'write');
  assert.deepEqual(
    [
      read({ toolName: 'bash', toolArgs: { command: 'ls' } })['tool'],
      read({ toolName: 'powershell', toolArgs: '{"command":"dir"}' })['command'],
    ],
    ['shell', 'dir'],
  );
  assert.equal(read({ toolName: 'view', toolArgs: { path: 'a' } })['tool'], null);
  assert.deepEqual(
    ['Write', 'Edit', 'MultiEdit'].map(
      (n) => read({ tool_name: n, tool_input: { file_path: '/x/a.js' } })['tool'],
    ),
    ['write', 'write', 'write'],
  );
  assert.deepEqual(
    [
      read({ tool_name: 'Bash', tool_input: { command: 'ls' } })['command'],
      paths({ toolName: 'create', toolArgs: { paths: ['a', 'b'] } }).length,
    ],
    ['ls', 2],
  );
  const patch = read({
    toolName: 'apply_patch',
    toolArgs: '*** Begin Patch\n*** Add File: src/a.js\n+x\n*** Move to: b.js\n*** End Patch',
  });
  assert.deepEqual(
    [checked(patch['paths'], listOfKind(isText)).map(slash), patch['unreadable']],
    [['/p/src/a.js', '/p/b.js'], false],
  );
  assert.equal(read({ toolName: 'apply_patch', toolArgs: { input: 'junk' } })['unreadable'], true);
  assert.deepEqual(
    [
      read({ toolName: 'create', toolArgs: 'not json' })['unreadable'],
      read({ toolName: 'create' })['paths'],
    ],
    [true, []],
  );
  assert.equal(read({ toolName: 'bash', toolArgs: {} })['command'], '');
});

test('gemini and antigravity read the keys their tool pages list', () => {
  const g = (tool_name: string, tool_input: object) =>
    fieldsOf(gemini.read(JSON.stringify({ cwd: '/p', tool_name, tool_input })));
  assert.equal(g('write_file', { file_path: '/p/a.js', content: 'x' })['tool'], 'write');
  assert.equal(checked(g('replace', { file_path: 'a.js' })['paths'], listOfKind(isText)).length, 1);
  assert.equal(g('run_shell_command', { command: 'ls' })['command'], 'ls');
  assert.equal(g('read_file', { file_path: 'a' })['tool'], null);
  assert.deepEqual(
    [
      g('write_file', { path: 'a.js' })['unreadable'],
      g('write_file', { absolute_path: '/p/b.js' })['unreadable'],
      g('write_file', { nothing: 'a.js' })['unreadable'],
    ],
    [false, false, true],
  );
  const a = (name: string, args: object) =>
    fieldsOf(antigravity.read(JSON.stringify({ cwd: '/p', toolCall: { id: 't', name, args } })));
  assert.equal(a('write_file', { Path: '/p/a.js', Content: 'x' })['tool'], 'write');
  assert.equal(checked(a('edit_file', { Path: 'a.js' })['paths'], listOfKind(isText)).length, 1);
  assert.equal(a('run_command', { CommandLine: 'ls' })['command'], 'ls');
  assert.deepEqual(
    [
      a('write_file', { TargetFile: 'a.js' })['unreadable'],
      a('edit_file', { Path: 'a', Target: 'x', Replacement: 'y' })['unreadable'],
      a('write_file', { path: 'a.js' })['unreadable'],
    ],
    [false, false, true],
  );
  assert.equal(antigravity.read(JSON.stringify({ cwd: '/p' })).tool, null);
});

test("each adapter answers in its tool's form, and nothing when there is nothing to refuse", () => {
  const deny: Decision = { kind: 'deny', reason: 'no /phaseproof:approve' };
  const c = copilot.answer(deny);
  assert.equal(c.code, 2);
  assert.deepEqual(parsed(c.text, isRecord), {
    permissionDecision: 'deny',
    permissionDecisionReason: 'no phaseproof approve',
  });
  assert.equal(c.err, 'no phaseproof approve');
  assert.deepEqual(
    [gemini.answer(deny).code, gemini.answer(deny).text, gemini.answer(deny).err],
    [2, '', 'no phaseproof approve'],
  );
  assert.deepEqual(
    [antigravity.answer(deny).code, parsed(antigravity.answer(deny).text, isRecord)],
    [0, { decision: 'deny', reason: 'no phaseproof approve' }],
  );
  for (const a of [copilot, gemini])
    assert.deepEqual(a.answer(null), { text: '', code: 0, err: '' });
  assert.deepEqual(antigravity.answer(null), { text: '{"decision":"allow"}', code: 0, err: '' });
});

test('a write whose path cannot be read is refused open or closed, naming the tool, and a message it cannot read is allowed', (t) => {
  const root = gitProject(t);
  const closed = judge({ root, host: 'gemini', write: [], unreadable: true, tool: 'write_file' });
  assert.equal(closed.allow, false);
  assert.match(reasonOf(closed), /path of this write_file call could not be read/);
  assert.doesNotMatch(reasonOf(closed), /apply_patch|Claude/);
  assert.equal(judge({ root, host: 'claude', write: [], unreadable: true }).allow, false);
  const bad = run(
    JSON.stringify({ cwd: root, tool_name: 'write_file', tool_input: { nothing: 1 } }),
    undefined,
    'gemini',
  );
  assert.equal(bad.code, 2);
  assert.equal(run('not json', undefined, 'gemini').code, 0);
  assert.equal(
    run(
      JSON.stringify({ cwd: root, tool_name: 'run_shell_command', tool_input: {} }),
      undefined,
      'gemini',
    ).code,
    0,
  );
  assert.equal(run('{}', undefined, 'nothing').text, '');
});

test("the owner-only list and the closed reviews apply on each new host, in that host's words", (t) => {
  const root = gitProject(t);
  const messages = {
    copilot: (command: string) =>
      JSON.stringify({ cwd: root, toolName: 'bash', toolArgs: { command } }),
    gemini: (command: string) =>
      JSON.stringify({ cwd: root, tool_name: 'run_shell_command', tool_input: { command } }),
    antigravity: (command: string) =>
      JSON.stringify({
        cwd: root,
        toolCall: { name: 'run_command', args: { CommandLine: command } },
      }),
  };
  const said = (r: { readonly text: string; readonly err?: string }) =>
    (r.text + r.err).replace('{"decision":"allow"}', '');
  for (const host of HOSTS) {
    const approve = said(run(messages[host](`node ${SCRIPT} approve 01`), undefined, host));
    assert.match(
      approve,
      /phaseproof approve. in their own terminal|phaseproof approve\\u0060 in their own terminal/,
    );
    assert.doesNotMatch(approve, /\/phaseproof:|Claude/);
    assert.match(
      said(
        run(
          messages[host]('echo VERDICT: PASS > .phaseproof/reviews/phase-01-code.md'),
          undefined,
          host,
        ),
      ),
      /belongs to the phaseproof script here/,
    );
    assert.equal(said(run(messages[host]('ls src'), undefined, host)), '', host);
    assert.equal(
      judge({ root, host, write: [join(root, '.phaseproof/reviews/phase-01-code.md')] }).allow,
      false,
      host,
    );
  }
});

test("install writes only that tool's config, records it, and shows its cautions", (t) => {
  for (const host of HOSTS) {
    const root = gitProject(t);
    const r = cli(root, 'install', host);
    assert.equal(r.code, 0, r.err);
    assert.match(
      r.out,
      new RegExp(`will write 1 file in this project:\\n  ${CONFIG[host].replaceAll('.', '\\.')}`),
    );
    assert.match(r.out, /built from the docs on 2026-12-13, not yet run on a live install/);
    assert.match(r.out, /shell command that writes a file is not seen/);
    assert.match(r.out, /Time: the hook took \d/);
    assert.doesNotMatch(r.out, /\.codex|AGENTS\.md|Claude/);
    assert.deepEqual(installedHosts(root), [host]);
    assert.deepEqual(hostProblems(root), []);
    assert.equal(existsSync(join(root, '.agents/skills')), false);
    assert.match(
      cli(root, 'install', host).out,
      new RegExp(`^${host} is already installed here\\. Nothing was written\\.`),
    );
    assert.match(cli(root, 'doctor').out, new RegExp(`hosts installed in this project: ${host}`));
    assert.equal(cli(root, 'uninstall', host).code, 0);
  }
  assert.ok(HOSTS.every((h) => LIMITS[h].some((l) => /Time: the hook took/.test(l))));
});

test('install adds to an existing config without overwriting, and uninstall puts the file back byte for byte', (t) => {
  const mine = {
    gemini:
      '{\n  "theme": "dark",\n  "hooks": {\n    "BeforeTool": [{"matcher": "x", "hooks": []}]\n  }\n}\n',
    antigravity: '{"mine": {"PreToolUse": []}}\n',
    copilot: '{"version": 1, "hooks": {"sessionStart": []}}\n',
  };
  for (const host of HOSTS) {
    const root = gitProject(t);
    put(root, CONFIG[host], mine[host]);
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'config');
    assert.equal(cli(root, 'install', host).code, 0);
    const text = readFileSync(join(root, CONFIG[host]), 'utf8');
    assert.match(
      text,
      host === 'gemini' ? /"theme": "dark"/ : host === 'antigravity' ? /"mine"/ : /sessionStart/,
    );
    assert.match(text, /hook\.mjs/);
    assert.equal(cli(root, 'uninstall', host).code, 0);
    assert.equal(readFileSync(join(root, CONFIG[host]), 'utf8'), mine[host]);
    assert.equal(status(root), '');
  }
});

test("an edited config keeps the owner's changes on uninstall, and a broken one is refused", (t) => {
  const root = gitProject(t);
  cli(root, 'install', 'gemini');
  const file = join(root, CONFIG.gemini);
  const written = parsed(readFileSync(file, 'utf8'), isRecord);
  writeFileSync(file, JSON.stringify({ ...written, theme: 'dark' }));
  const r = cli(root, 'uninstall', 'gemini');
  assert.match(r.out, /was edited since install/);
  assert.deepEqual(parsed(readFileSync(file, 'utf8'), isRecord), { theme: 'dark' });
  const bad = gitProject(t);
  put(bad, CONFIG.antigravity, '{ nope');
  const refused = cli(bad, 'install', 'antigravity');
  assert.equal(refused.code, 1);
  assert.match(refused.err, /not valid JSON, so nothing was written/);
  assert.deepEqual(installedHosts(bad), []);
  assert.match(
    cli(bad, 'install', 'devin').err,
    /usage: phaseproof install <codex\|copilot\|gemini\|antigravity>/,
  );
});

test('by its path, install then uninstall leaves git status clean for each tool', (t) => {
  for (const host of HOSTS) {
    const root = gitProject(t);
    const i = owner(root, 'install', host);
    assert.equal(i.status, 0, i.stderr);
    assert.notEqual(status(root), '');
    const u = owner(root, 'uninstall', host);
    assert.equal(u.status, 0, u.stderr);
    assert.equal(status(root), '', host);
  }
});

test('the hook config an install wrote is closed to the agent', (t) => {
  const root = gitProject(t);
  cli(root, 'install', 'copilot');
  const d = judge({ root, host: 'copilot', write: [join(root, CONFIG.copilot)] });
  assert.equal(d.allow, false);
  assert.match(reasonOf(d), /holds the hook phaseproof installed/);
});

test('hosts lists thirteen tools, each with a level, and the new ones with the date the reference was read', (t) => {
  const rows = hostsTable();
  assert.equal(rows.length, 13);
  assert.deepEqual(
    rows.filter((r) => r.level === 'built from the docs').map((r) => [r.name, r.checked]),
    [
      ['GitHub Copilot CLI', '2026-12-13'],
      ['Gemini CLI', '2026-12-13'],
      ['Antigravity CLI', '2026-12-13'],
    ],
  );
  assert.equal(rows.find((r) => r.name === 'Aider')?.level, 'advisory');
  assert.equal(rows.filter((r) => r.level === 'not supported yet').length, 7);
  assert.ok(rows.every((r) => r.cautions && r.blocks));
  const root = gitProject(t);
  cli(root, 'install', 'gemini');
  assert.match(
    cli(root, 'hosts').out,
    /Gemini CLI\s+built from the docs\s+blocks writes: .*\(installed here\)/,
  );
  assert.match(formatHosts(rows), /Devin CLI\s+not supported yet[\s\S]*checked 2026-12-13/);
});

test("copilot's admission and sandbox limits are in install, hosts and the docs", (t) => {
  const root = gitProject(t);
  const out = cli(root, 'install', 'copilot').out;
  for (const text of [
    out,
    cli(root, 'hosts').out,
    readFileSync(new URL('../docs/guide/other-tools.md', import.meta.url), 'utf8'),
  ]) {
    assert.match(text, /workspace admission/);
    assert.match(text, /folder its config was loaded from|folder it was loaded from/);
    assert.match(text, /crash/);
  }
  assert.match(out, /\.github\/hooks\//);
});

test('a message with no usable cwd is judged in the folder the hook runs in on the new hosts, and Codex is read as before', (t) => {
  const root = gitProject(t);
  cli(root, 'install', 'gemini');
  const hook = fileURLToPath(new URL('../scripts/hook.mjs', import.meta.url));
  const send = (host: string, message: object, where = root) =>
    spawnSync(process.execPath, [hook, '--host', host], {
      input: JSON.stringify(message),
      encoding: 'utf8',
      cwd: where,
    });
  const gem = (cwd: string | null | undefined, rel: string) => ({
    hook_event_name: 'BeforeTool',
    tool_name: 'write_file',
    tool_input: { file_path: rel, content: 'x' },
    ...(cwd === undefined ? {} : { cwd }),
  });
  for (const cwd of ['', undefined, null]) {
    assert.equal(send('gemini', gem(cwd, '.phaseproof/approvals/x.json')).status, 2, String(cwd));
    assert.equal(send('gemini', gem(cwd, 'src/a.js')).status, 2, `${cwd} closed code`);
  }
  assert.equal(send('gemini', gem('', 'docs/a.md')).status, 0);
  const outside = tempProject(t);
  assert.equal(send('gemini', gem('', '.phaseproof/approvals/x.json'), outside).status, 0);
  const codex = (cwd: string | undefined) => ({
    hook_event_name: 'PreToolUse',
    tool_name: 'apply_patch',
    tool_input: { command: '*** Begin Patch\n*** Add File: src/a.js\n+x\n*** End Patch' },
    ...(cwd === undefined ? {} : { cwd }),
  });
  for (const cwd of ['', undefined])
    assert.equal(
      send('codex', codex(cwd)).stdout,
      '',
      `codex with cwd ${cwd} gives no answer, as on origin/main`,
    );
  assert.match(send('codex', codex(root)).stdout, /phase 01 is not approved/);
});

test('install then uninstall puts a config that already held {} or a version back byte for byte, with git clean', (t) => {
  for (const host of HOSTS) {
    for (const before of ['{}\n', '{"version":1}\n', '{"version": 1, "hooks": {}}\n']) {
      const root = gitProject(t);
      put(root, CONFIG[host], before);
      git(root, 'add', '-A');
      git(root, 'commit', '-qm', 'config');
      assert.equal(cli(root, 'install', host).code, 0);
      assert.equal(cli(root, 'uninstall', host).code, 0);
      assert.equal(readFileSync(join(root, CONFIG[host]), 'utf8'), before, `${host} ${before}`);
      assert.equal(status(root), '');
    }
    const root = gitProject(t);
    put(root, CONFIG[host], '{}\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'config');
    cli(root, 'install', host);
    writeFileSync(
      join(root, CONFIG[host]),
      readFileSync(join(root, CONFIG[host]), 'utf8').replace(/\n$/, ' \n'),
    );
    assert.equal(cli(root, 'uninstall', host).code, 0);
    assert.equal(parseJson(readFileSync(join(root, CONFIG[host]), 'utf8')) !== null, true);
    assert.doesNotMatch(readFileSync(join(root, CONFIG[host]), 'utf8'), /hook\.mjs/);
  }
});

test('a missing or damaged record does not let install add a second phaseproof entry', (t) => {
  for (const host of [...HOSTS, 'codex'] as const) {
    for (const damage of ['delete', 'garbage']) {
      const root = gitProject(t);
      const file = join(root, { ...CONFIG, codex: '.codex/hooks.json' }[host]);
      assert.equal(cli(root, 'install', host).code, 0);
      const once = readFileSync(file, 'utf8');
      const record = join(root, '.phaseproof/approvals/hosts.json');
      if (damage === 'delete') rmSync(record);
      else writeFileSync(record, '{ nope');
      if (damage === 'garbage') {
        assert.match(cli(root, 'install', host).err, /cannot be read/);
        rmSync(record);
      }
      const again = cli(root, 'install', host);
      assert.equal(again.code, 1, `${host} ${damage}`);
      assert.match(again.err, new RegExp(`already holds a phaseproof entry for ${host}`));
      assert.match(again.err, /Remove that entry by hand/);
      assert.equal(readFileSync(file, 'utf8'), once, 'nothing was written');
    }
  }
});

test('the damaged-record message names a step that works, and the Codex shape error reads as on origin/main', (t) => {
  const root = gitProject(t);
  cli(root, 'install', 'gemini');
  writeFileSync(join(root, '.phaseproof/approvals/hosts.json'), '{ nope');
  const text = textValue(hostProblems(root)[0]);
  assert.match(text, /install <host> again/);
  assert.doesNotMatch(text, /uninstall codex/);
  const bad = gitProject(t);
  put(bad, '.codex/hooks.json', '{"hooks": 5}');
  assert.match(
    cli(bad, 'install', 'codex').err,
    /does not have the shape \{"hooks": \{\.\.\.\}\}, so nothing was written/,
  );
});

test('the install and uninstall skills list every host', () => {
  for (const name of ['install', 'uninstall']) {
    const text = readFileSync(new URL(`../skills/${name}/SKILL.md`, import.meta.url), 'utf8');
    for (const host of ['Codex', 'Copilot', 'Gemini', 'Antigravity'])
      assert.match(text, new RegExp(host));
    assert.match(text, /argument-hint: "codex \| copilot \| gemini \| antigravity"/);
  }
});
