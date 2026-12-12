import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as antigravity from '../scripts/hosts/antigravity.mjs';
import * as copilot from '../scripts/hosts/copilot.mjs';
import * as gemini from '../scripts/hosts/gemini.mjs';
import { run } from '../scripts/hook.mjs';
import { judge } from '../scripts/lib/decide.mjs';
import { formatHosts, hostsTable, LIMITS } from '../scripts/lib/hosts.mjs';
import { hostProblems, installedHosts } from '../scripts/lib/install.mjs';
import { cli, git, gitProject, put } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/phaseproof.mjs', import.meta.url));
const status = (root) => git(root, 'status', '--porcelain');
const HOSTS = ['copilot', 'gemini', 'antigravity'];
const CONFIG = { copilot: '.github/hooks/phaseproof.json', gemini: '.gemini/settings.json', antigravity: '.agents/hooks.json' };
const owner = (root, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, encoding: 'utf8' });
const slash = (p) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '');

test('copilot reads camelCase and snake_case messages, arguments as an object or a JSON string', () => {
  const read = (m) => copilot.read(JSON.stringify({ cwd: '/p', ...m }));
  assert.deepEqual(read({ toolName: 'create', toolArgs: { path: 'src/a.js' } }).paths.map(slash), ['/p/src/a.js']);
  assert.equal(read({ toolName: 'edit', toolArgs: '{"path":"/x/b.js"}' }).paths.length, 1);
  assert.equal(read({ tool_name: 'edit', tool_input: { path: '/x/b.js' } }).tool, 'write');
  assert.deepEqual([read({ toolName: 'bash', toolArgs: { command: 'ls' } }).tool, read({ toolName: 'powershell', toolArgs: '{"command":"dir"}' }).command], ['shell', 'dir']);
  assert.equal(read({ toolName: 'view', toolArgs: { path: 'a' } }).tool, null);
  assert.deepEqual([read({ toolName: 'create', toolArgs: 'not json' }).unreadable, read({ toolName: 'create' }).paths], [true, []]);
  assert.equal(read({ toolName: 'bash', toolArgs: {} }).command, '');
});

test('gemini and antigravity read the keys their tool pages list', () => {
  const g = (tool_name, tool_input) => gemini.read(JSON.stringify({ cwd: '/p', tool_name, tool_input }));
  assert.equal(g('write_file', { file_path: '/p/a.js', content: 'x' }).tool, 'write');
  assert.equal(g('replace', { file_path: 'a.js' }).paths.length, 1);
  assert.equal(g('run_shell_command', { command: 'ls' }).command, 'ls');
  assert.equal(g('read_file', { file_path: 'a' }).tool, null);
  assert.equal(g('write_file', { path: 'a.js' }).unreadable, true);
  const a = (name, args) => antigravity.read(JSON.stringify({ cwd: '/p', toolCall: { id: 't', name, args } }));
  assert.equal(a('write_file', { Path: '/p/a.js', Content: 'x' }).tool, 'write');
  assert.equal(a('edit_file', { Path: 'a.js' }).paths.length, 1);
  assert.equal(a('run_command', { CommandLine: 'ls' }).command, 'ls');
  assert.equal(a('write_file', { path: 'a.js' }).unreadable, true);
  assert.equal(antigravity.read(JSON.stringify({ cwd: '/p' })).tool, null);
});

test('each adapter answers in its tool\'s form, and nothing when there is nothing to refuse', () => {
  const deny = { kind: 'deny', reason: 'no /phaseproof:approve' };
  const c = copilot.answer(deny);
  assert.equal(c.code, 2);
  assert.deepEqual(JSON.parse(c.text), { permissionDecision: 'deny', permissionDecisionReason: 'no phaseproof approve' });
  assert.equal(c.err, 'no phaseproof approve');
  assert.deepEqual([gemini.answer(deny).code, gemini.answer(deny).text, gemini.answer(deny).err], [2, '', 'no phaseproof approve']);
  assert.deepEqual([antigravity.answer(deny).code, JSON.parse(antigravity.answer(deny).text)], [0, { decision: 'deny', reason: 'no phaseproof approve' }]);
  for (const a of [copilot, gemini, antigravity]) assert.deepEqual(a.answer(null), { text: '', code: 0, err: '' });
});

test('a write whose path cannot be read is refused while code is closed, and a message it cannot read is allowed', (t) => {
  const root = gitProject(t);
  const closed = judge({ root, host: 'gemini', write: [], unreadable: true });
  assert.equal(closed.allow, false);
  assert.match(closed.reason, /no file path phaseproof can read/);
  assert.doesNotMatch(closed.reason, /apply_patch|Claude/);
  assert.equal(judge({ root, host: 'claude', write: [], unreadable: true }).allow, false);
  const bad = run(JSON.stringify({ cwd: root, tool_name: 'write_file', tool_input: { nothing: 1 } }), undefined, 'gemini');
  assert.equal(bad.code, 2);
  assert.equal(run('not json', undefined, 'gemini').code, 0);
  assert.equal(run(JSON.stringify({ cwd: root, tool_name: 'run_shell_command', tool_input: {} }), undefined, 'gemini').code, 0);
  assert.equal(run('{}', undefined, 'nothing').text, '');
});

test('the owner-only list and the closed reviews apply on each new host, in that host\'s words', (t) => {
  const root = gitProject(t);
  const messages = {
    copilot: (command) => JSON.stringify({ cwd: root, toolName: 'bash', toolArgs: { command } }),
    gemini: (command) => JSON.stringify({ cwd: root, tool_name: 'run_shell_command', tool_input: { command } }),
    antigravity: (command) => JSON.stringify({ cwd: root, toolCall: { name: 'run_command', args: { CommandLine: command } } }),
  };
  const said = (r) => r.text + r.err;
  for (const host of HOSTS) {
    const approve = said(run(messages[host](`node ${SCRIPT} approve 01`), undefined, host));
    assert.match(approve, /phaseproof approve. in their own terminal|phaseproof approve\\u0060 in their own terminal/);
    assert.doesNotMatch(approve, /\/phaseproof:|Claude/);
    assert.match(said(run(messages[host]('echo VERDICT: PASS > .phaseproof/reviews/phase-01-code.md'), undefined, host)), /belongs to the phaseproof script here/);
    assert.equal(said(run(messages[host]('ls src'), undefined, host)), '', host);
    assert.equal(judge({ root, host, write: [join(root, '.phaseproof/reviews/phase-01-code.md')] }).allow, false, host);
  }
});

test('install writes only that tool\'s config, records it, and shows its cautions', (t) => {
  for (const host of HOSTS) {
    const root = gitProject(t);
    const r = cli(root, 'install', host);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, new RegExp(`will write 1 file in this project:\\n  ${CONFIG[host].replaceAll('.', '\\.')}`));
    assert.match(r.out, /built from the docs on 2026-12-13, not yet run on a live install/);
    assert.match(r.out, /shell command that writes a file is not seen/);
    assert.match(r.out, /Time: the hook took \d/);
    assert.doesNotMatch(r.out, /\.codex|AGENTS\.md|Claude/);
    assert.deepEqual(installedHosts(root), [host]);
    assert.deepEqual(hostProblems(root), []);
    assert.equal(existsSync(join(root, '.agents/skills')), false);
    assert.match(cli(root, 'install', host).out, new RegExp(`^${host} is already installed here\\. Nothing was written\\.`));
    assert.match(cli(root, 'doctor').out, new RegExp(`hosts installed in this project: ${host}`));
    assert.equal(cli(root, 'uninstall', host).code, 0);
  }
  assert.ok(HOSTS.every((h) => LIMITS[h].some((l) => /Time: the hook took/.test(l))));
});

test('install adds to an existing config without overwriting, and uninstall puts the file back byte for byte', (t) => {
  const mine = { gemini: '{\n  "theme": "dark",\n  "hooks": {\n    "BeforeTool": [{"matcher": "x", "hooks": []}]\n  }\n}\n', antigravity: '{"mine": {"PreToolUse": []}}\n', copilot: '{"version": 1, "hooks": {"sessionStart": []}}\n' };
  for (const host of HOSTS) {
    const root = gitProject(t);
    put(root, CONFIG[host], mine[host]);
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'config');
    assert.equal(cli(root, 'install', host).code, 0);
    const text = readFileSync(join(root, CONFIG[host]), 'utf8');
    assert.match(text, host === 'gemini' ? /"theme": "dark"/ : host === 'antigravity' ? /"mine"/ : /sessionStart/);
    assert.match(text, /hook\.mjs/);
    assert.equal(cli(root, 'uninstall', host).code, 0);
    assert.equal(readFileSync(join(root, CONFIG[host]), 'utf8'), mine[host]);
    assert.equal(status(root), '');
  }
});

test('an edited config keeps the owner\'s changes on uninstall, and a broken one is refused', (t) => {
  const root = gitProject(t);
  cli(root, 'install', 'gemini');
  const file = join(root, CONFIG.gemini);
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), theme: 'dark' }));
  const r = cli(root, 'uninstall', 'gemini');
  assert.match(r.out, /was edited since install/);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { theme: 'dark' });
  const bad = gitProject(t);
  put(bad, CONFIG.antigravity, '{ nope');
  const refused = cli(bad, 'install', 'antigravity');
  assert.equal(refused.code, 1);
  assert.match(refused.err, /not valid JSON, so nothing was written/);
  assert.deepEqual(installedHosts(bad), []);
  assert.match(cli(bad, 'install', 'devin').err, /usage: phaseproof install <codex\|copilot\|gemini\|antigravity>/);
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
  assert.match(d.reason, /holds the hook phaseproof installed/);
});

test('hosts lists thirteen tools, each with a level, and the new ones with the date the reference was read', (t) => {
  const rows = hostsTable();
  assert.equal(rows.length, 13);
  assert.deepEqual(rows.filter((r) => r.level === 'built from the docs').map((r) => [r.name, r.checked]), [['GitHub Copilot CLI', '2026-12-13'], ['Gemini CLI', '2026-12-13'], ['Antigravity CLI', '2026-12-13']]);
  assert.equal(rows.find((r) => r.name === 'Aider').level, 'advisory');
  assert.equal(rows.filter((r) => r.level === 'not supported yet').length, 7);
  assert.ok(rows.every((r) => r.cautions && r.blocks));
  const root = gitProject(t);
  cli(root, 'install', 'gemini');
  assert.match(cli(root, 'hosts').out, /Gemini CLI\s+built from the docs\s+blocks writes: .*\(installed here\)/);
  assert.match(formatHosts(rows), /Devin CLI\s+not supported yet[\s\S]*checked 2026-12-13/);
});
