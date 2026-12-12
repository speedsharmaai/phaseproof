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
import { hostProblems, installHost, installedHosts, uninstallHost } from '../scripts/lib/install.mjs';
import { main } from '../scripts/phaseproof.mjs';
import { recordLine, startRecord, stopRecord, trim } from '../scripts/record.mjs';
import { ownerAction } from '../scripts/lib/owner.mjs';
import { cli, git, gitProject, put, tempProject } from './helpers.mjs';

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
  assert.deepEqual(['Write', 'Edit', 'MultiEdit'].map((n) => read({ tool_name: n, tool_input: { file_path: '/x/a.js' } }).tool), ['write', 'write', 'write']);
  assert.deepEqual([read({ tool_name: 'Bash', tool_input: { command: 'ls' } }).command, read({ toolName: 'create', toolArgs: { paths: ['a', 'b'] } }).paths.length], ['ls', 2]);
  const patch = read({ toolName: 'apply_patch', toolArgs: '*** Begin Patch\n*** Add File: src/a.js\n+x\n*** Move to: b.js\n*** End Patch' });
  assert.deepEqual([patch.paths.map(slash), patch.unreadable], [['/p/src/a.js', '/p/b.js'], false]);
  assert.equal(read({ toolName: 'apply_patch', toolArgs: { input: 'junk' } }).unreadable, true);
  assert.deepEqual([read({ toolName: 'create', toolArgs: 'not json' }).unreadable, read({ toolName: 'create' }).paths], [true, []]);
  assert.equal(read({ toolName: 'bash', toolArgs: {} }).command, '');
});

test('gemini and antigravity read the keys their tool pages list', () => {
  const g = (tool_name, tool_input) => gemini.read(JSON.stringify({ cwd: '/p', tool_name, tool_input }));
  assert.equal(g('write_file', { file_path: '/p/a.js', content: 'x' }).tool, 'write');
  assert.equal(g('replace', { file_path: 'a.js' }).paths.length, 1);
  assert.equal(g('run_shell_command', { command: 'ls' }).command, 'ls');
  assert.equal(g('read_file', { file_path: 'a' }).tool, null);
  assert.deepEqual([g('write_file', { path: 'a.js' }).unreadable, g('write_file', { absolute_path: '/p/b.js' }).unreadable, g('write_file', { nothing: 'a.js' }).unreadable], [false, false, true]);
  const a = (name, args) => antigravity.read(JSON.stringify({ cwd: '/p', toolCall: { id: 't', name, args } }));
  assert.equal(a('write_file', { Path: '/p/a.js', Content: 'x' }).tool, 'write');
  assert.equal(a('edit_file', { Path: 'a.js' }).paths.length, 1);
  assert.equal(a('run_command', { CommandLine: 'ls' }).command, 'ls');
  assert.deepEqual([a('write_file', { TargetFile: 'a.js' }).unreadable, a('edit_file', { Path: 'a', Target: 'x', Replacement: 'y' }).unreadable, a('write_file', { path: 'a.js' }).unreadable], [false, false, true]);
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
  for (const a of [copilot, gemini]) assert.deepEqual(a.answer(null), { text: '', code: 0, err: '' });
  assert.deepEqual(antigravity.answer(null), { text: '{"decision":"allow"}', code: 0, err: '' });
});

test('a write whose path cannot be read is refused open or closed, naming the tool, and a message it cannot read is allowed', (t) => {
  const root = gitProject(t);
  const closed = judge({ root, host: 'gemini', write: [], unreadable: true, tool: 'write_file' });
  assert.equal(closed.allow, false);
  assert.match(closed.reason, /path of this write_file call could not be read/);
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
  const said = (r) => (r.text + r.err).replace('{"decision":"allow"}', '');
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

const RECORD = fileURLToPath(new URL('../scripts/record.mjs', import.meta.url));
const messagesOf = (root) => readFileSync(join(root, '.phaseproof/cache/host-messages.jsonl'), 'utf8').split('\n').filter(Boolean);

test('trim keeps keys, numbers and values up to 40 characters, and turns longer strings into their length at any depth', () => {
  const long = 'x'.repeat(41);
  assert.equal(trim('x'.repeat(40)), 'x'.repeat(40));
  assert.equal(trim(long), '[41 characters]');
  assert.deepEqual(trim({ a: [long, 1, null, { b: long }], n: 5, ok: true }), { a: ['[41 characters]', 1, null, { b: '[41 characters]' }], n: 5, ok: true });
});

test('a recorded line is never longer than 2,000 characters, whatever the message holds', () => {
  const many = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`key${i}`, 'value'.repeat(10)]));
  for (const raw of [JSON.stringify({ cwd: '/p', tool_input: { content: 'y'.repeat(50000), command: 'z'.repeat(9000) } }), JSON.stringify(many), 'not json at all'.repeat(500), '[]', 'null']) {
    const line = recordLine('gemini', raw);
    assert.ok(line.length <= 2000, line.length);
    assert.equal(JSON.parse(line).host, 'gemini');
  }
  assert.doesNotMatch(recordLine('gemini', JSON.stringify({ content: 'y'.repeat(50000) })), /yyyy/);
  assert.match(recordLine('gemini', JSON.stringify({ tool_name: 'write_file', cwd: '/p' })), /"tool_name":"write_file"/);
});

test('the recording hook saves a trimmed line, prints nothing and exits 0, even for a message it cannot read', (t) => {
  const root = gitProject(t);
  const send = (input) => spawnSync(process.execPath, [RECORD, '--host', 'copilot'], { input, encoding: 'utf8', cwd: root });
  const big = send(JSON.stringify({ cwd: root, toolName: 'create', toolArgs: { path: 'src/a.js', file_text: 'q'.repeat(5000) } }));
  assert.deepEqual([big.status, big.stdout, big.stderr], [0, '', '']);
  assert.equal(send('garbage').status, 0);
  const lines = messagesOf(root);
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.length <= 2000));
  assert.match(lines[0], /\[5000 characters\]/);
  assert.doesNotMatch(lines[0], /qqqq/);
});

test('hosts --record puts a logging hook in that tool\'s config and --stop takes it out, for every tool it knows', (t) => {
  for (const host of ['codex', 'copilot', 'gemini', 'antigravity', 'devin']) {
    const root = gitProject(t);
    const r = cli(root, 'hosts', '--record', host);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, new RegExp(`recording ${host}`));
    assert.match(readFileSync(join(root, '.phaseproof/.gitignore'), 'utf8'), /cache\//);
    assert.ok((readFileSync(join(root, { codex: '.codex/hooks.json', copilot: '.github/hooks/phaseproof.json', gemini: '.gemini/settings.json', antigravity: '.agents/hooks.json', devin: '.devin/hooks.v1.json' }[host]), 'utf8').match(/record\.mjs/g) ?? []).length >= 2, host);
    assert.equal(cli(root, 'hosts', '--record', 'gemini').code, 1);
    const sent = spawnSync(process.execPath, [RECORD, '--host', host], { input: JSON.stringify({ cwd: root, tool_name: 'x' }), encoding: 'utf8' });
    assert.equal(sent.status, 0);
    const stop = cli(root, 'hosts', '--record', host, '--stop');
    assert.equal(stop.code, 0, stop.err);
    assert.match(stop.out, /1 message saved in \.phaseproof\/cache\/host-messages\.jsonl/);
    assert.equal(git(root, 'status', '--porcelain'), '', host);
    assert.equal(cli(root, 'hosts', '--record', host, '--stop').code, 1);
  }
});

test('hosts --record refuses a tool it does not know, a missing tool and extra words', (t) => {
  const root = gitProject(t);
  for (const args of [['--record'], ['--record', 'cursor'], ['--record', 'codex', 'extra'], ['--stop'], ['--record', 'codex', '--stop', 'x']]) assert.equal(cli(root, 'hosts', ...args).code, 1, args.join(' '));
  assert.equal(cli(root, 'hosts').code, 0);
});

test('hosts --record is refused to an agent and plain hosts is not, by the script path and the short name, on every host', (t) => {
  assert.equal(ownerAction('node /p/scripts/phaseproof.mjs hosts --record codex'), 'hosts --record');
  assert.equal(ownerAction('node /p/scripts/phaseproof.mjs hosts'), null);
  assert.equal(ownerAction('echo --record x | xargs node /p/scripts/phaseproof.mjs hosts'), 'hosts --record');
  assert.equal(ownerAction('echo hosts | xargs node /p/scripts/phaseproof.mjs --record'), 'hosts --record');
  assert.equal(ownerAction('echo x | xargs node /p/scripts/phaseproof.mjs hosts'), null);
  const root = gitProject(t);
  const shells = {
    claude: (command) => ({ tool_name: 'Bash', tool_input: { command }, cwd: root }),
    copilot: (command) => ({ toolName: 'bash', toolArgs: { command }, cwd: root }),
    gemini: (command) => ({ tool_name: 'run_shell_command', tool_input: { command }, cwd: root }),
    antigravity: (command) => ({ toolCall: { name: 'run_command', args: { CommandLine: command } }, cwd: root }),
  };
  const said = (host, command) => { const r = run(JSON.stringify(shells[host](command)), root, host); return (r.text + (r.err ?? '')).replace('{"decision":"allow"}', ''); };
  for (const host of Object.keys(shells)) {
    for (const prefix of [`node ${SCRIPT}`, 'phaseproof', 'npx github:speedsharmaai/phaseproof']) {
      assert.match(said(host, `${prefix} hosts --record codex`), /hosts --record belongs to the owner/, `${host}: ${prefix}`);
      assert.match(said(host, `${prefix} hosts --record codex --stop`), /belongs to the owner/, host);
      assert.equal(said(host, `${prefix} hosts`), '', `${host}: ${prefix} hosts`);
    }
    assert.equal(said(host, 'echo hosts --record'), '', host);
    assert.match(said(host, `echo --record codex | xargs node ${SCRIPT} hosts`), /belongs to the owner/, `${host}: xargs, flag first`);
    assert.match(said(host, `echo hosts | xargs node ${SCRIPT} --record`), /belongs to the owner/, `${host}: xargs, action first`);
    assert.equal(said(host, `echo codex | xargs node ${SCRIPT} hosts`), '', `${host}: xargs, no flag`);
  }
  const err = [];
  assert.equal(main(['hosts', '--record', 'codex'], { root, out: () => {}, err: (s) => err.push(s), shortName: true, terminal: () => false }), 1);
  assert.match(err.join(''), /needs a terminal/);
  assert.equal(main(['hosts'], { root, out: () => {}, err: () => {}, shortName: true, terminal: () => false }), 0);
  assert.equal(existsSync(join(root, '.codex')), false);
});

test('copilot\'s admission and sandbox limits are in install, hosts and the README', (t) => {
  const root = gitProject(t);
  const out = cli(root, 'install', 'copilot').out;
  for (const text of [out, cli(root, 'hosts').out, readFileSync(new URL('../README.md', import.meta.url), 'utf8')]) {
    assert.match(text, /workspace admission/);
    assert.match(text, /folder its config was loaded from|folder it was loaded from/);
    assert.match(text, /crash/);
  }
  assert.match(out, /\.github\/hooks\//);
});

test('a recorded line keeps the keys of arguments sent as a JSON string, and the tool name when it is cut down', () => {
  const args = JSON.stringify({ path: 'src/a.js', file_text: 'q'.repeat(900) });
  const line = JSON.parse(recordLine('copilot', JSON.stringify({ toolName: 'create', toolArgs: args })));
  assert.deepEqual(line.message.toolArgs, { path: 'src/a.js', file_text: '[900 characters]' });
  const many = JSON.stringify({ toolName: 'bash', ...Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`k${i}`, 'v'.repeat(30)])) });
  const cut = JSON.parse(recordLine('copilot', many));
  assert.equal(cut.message.tool, 'bash');
  assert.ok(cut.message.keys.includes('toolName'));
  assert.equal(JSON.parse(recordLine('gemini', JSON.stringify({ tool_name: 'write_file', ...Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`k${i}`, 'v'.repeat(30)])) }))).message.tool, 'write_file');
  assert.equal(JSON.parse(recordLine('antigravity', JSON.stringify({ toolCall: { name: 'run_command' }, ...Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`k${i}`, 'v'.repeat(30)])) }))).message.tool, 'run_command');
});

test('the recording hook writes nothing for a message whose folder is not a phaseproof project', (t) => {
  const outside = tempProject(t);
  const r = spawnSync(process.execPath, [RECORD, '--host', 'gemini'], { input: JSON.stringify({ cwd: outside, tool_name: 'x' }), encoding: 'utf8', cwd: outside });
  assert.equal(r.status, 0);
  assert.equal(existsSync(join(outside, '.phaseproof')), false);
});

test('record and install in either order leave no stub config behind (the first version of the order test)', (t) => {
  const orders = [['record', 'install', 'stop', 'uninstall'], ['record', 'install', 'uninstall', 'stop'], ['install', 'record', 'stop', 'uninstall'], ['install', 'record', 'uninstall', 'stop']];
  for (const host of HOSTS) {
    for (const order of orders) {
      const root = gitProject(t);
      const step = { record: ['hosts', '--record', host], install: ['install', host], stop: ['hosts', '--record', host, '--stop'], uninstall: ['uninstall', host] };
      for (const name of order) assert.equal(cli(root, ...step[name]).code, 0, `${host} ${order.join(' ')} at ${name}`);
      assert.equal(status(root), '', `${host} ${order.join(' ')}`);
      assert.equal(existsSync(join(root, CONFIG[host])), false, `${host} ${order.join(' ')}`);
    }
  }
});

test('a config that held something of its own keeps it when record and install overlap', (t) => {
  const root = gitProject(t);
  put(root, CONFIG.gemini, '{"theme":"dark"}\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'mine');
  for (const args of [['hosts', '--record', 'gemini'], ['install', 'gemini'], ['uninstall', 'gemini'], ['hosts', '--record', 'gemini', '--stop']]) assert.equal(cli(root, ...args).code, 0);
  assert.equal(readFileSync(join(root, CONFIG.gemini), 'utf8'), '{"theme":"dark"}\n');
  assert.equal(status(root), '');
});

const SECRETS = ['sk-live-SECRET123', 'postgres://admin:hunter2@db.internal:5432', 'AKIAIOSFODNN7EXAMPLE'];
const leaks = (line) => SECRETS.filter((x) => line.includes(x));

test('a recording keeps no secret from file contents or arguments, however they are wrapped', () => {
  const file = JSON.stringify({ apiKey: SECRETS[0], database: SECRETS[1], note: 'x'.repeat(250) });
  const cases = [
    ['copilot', { toolName: 'create', cwd: '/p', toolArgs: JSON.stringify({ path: 'src/a.js', file_text: file }) }],
    ['copilot', { toolName: 'create', cwd: '/p', toolArgs: { path: 'src/a.js', file_text: file } }],
    ['gemini', { tool_name: 'write_file', cwd: '/p', tool_input: { file_path: 'src/a.js', content: file } }],
    ['gemini', { tool_name: 'write_file', cwd: '/p', tool_input: JSON.stringify({ file_path: 'src/a.js', content: file }) }],
    ['antigravity', { toolCall: { name: 'write_file', args: JSON.stringify({ Path: 'src/a.js', Content: file }) }, cwd: '/p' }],
    ['codex', { tool_name: 'Bash', tool_input: { command: `curl -H "Authorization: ${SECRETS[0]}-with-a-long-tail-of-text" ${SECRETS[1]}` } }],
    ['copilot', { toolName: 'bash', toolArgs: { command: `echo token=${'k'.repeat(50)} ${SECRETS[2]}-padding-padding-padding` } }],
    ['gemini', { tool_name: 'write_file', tool_input: { content: `[ "${SECRETS[0]}", "${SECRETS[1]}", "padding padding padding" ]` } }],
    ['gemini', { tool_name: 'write_file', tool_input: { content: [{ deep: { deeper: `${SECRETS[1]} and some more words here` } }] } }],
  ];
  for (const [host, message] of cases) {
    const line = recordLine(host, JSON.stringify(message));
    assert.deepEqual(leaks(line), [], line);
    assert.ok(line.length <= 2000);
  }
  const kept = JSON.parse(recordLine('gemini', JSON.stringify({ tool_name: 'write_file', n: 3, ok: false, tool_input: { file_path: 'src/a.js', content: file } }))).message;
  assert.deepEqual([kept.tool_name, kept.n, kept.ok, kept.tool_input.file_path, Object.keys(kept.tool_input)], ['write_file', 3, false, 'src/a.js', ['file_path', 'content']]);
});

const ORDERS = [['record', 'install', 'stop', 'uninstall'], ['record', 'install', 'uninstall', 'stop'], ['install', 'record', 'stop', 'uninstall'], ['install', 'record', 'uninstall', 'stop']];
const STEPS = (host) => ({ record: ['hosts', '--record', host], install: ['install', host], stop: ['hosts', '--record', host, '--stop'], uninstall: ['uninstall', host] });
const CONFIGS = { ...CONFIG, codex: '.codex/hooks.json' };

test('record and install in any order, with a config that already held {} or {"version":1}, put the exact bytes back and leave git clean', (t) => {
  for (const host of [...HOSTS, 'codex']) {
    for (const before of ['{}\n', '{"version":1}\n', '{"version": 1, "hooks": {}}\n']) {
      for (const order of ORDERS) {
        const root = gitProject(t);
        put(root, CONFIGS[host], before);
        git(root, 'add', '-A');
        git(root, 'commit', '-qm', 'config');
        for (const name of order) assert.equal(cli(root, ...STEPS(host)[name]).code, 0, `${host} ${JSON.stringify(before)} ${order.join(' ')} at ${name}`);
        assert.equal(status(root), '', `${host} ${JSON.stringify(before)} ${order.join(' ')}`);
        assert.equal(readFileSync(join(root, CONFIGS[host]), 'utf8'), before);
      }
    }
  }
});

test('record and install in any order leave no file behind, codex included', (t) => {
  for (const host of [...HOSTS, 'codex']) {
    for (const order of ORDERS) {
      const root = gitProject(t);
      for (const name of order) assert.equal(cli(root, ...STEPS(host)[name]).code, 0, `${host} ${order.join(' ')} at ${name}`);
      assert.equal(status(root), '', `${host} ${order.join(' ')}`);
      assert.equal(existsSync(join(root, CONFIGS[host])), false, `${host} ${order.join(' ')}`);
    }
  }
});

test('the same orders work when the plugin sits in a Windows-style folder, because entries are known by the record and not by their text', (t) => {
  const pluginRoot = 'C:\\p\\phase proof';
  for (const host of HOSTS) {
    for (const order of ORDERS) {
      const root = gitProject(t);
      const steps = { record: () => startRecord(root, host, { pluginRoot }), install: () => installHost(root, host, { pluginRoot }), stop: () => stopRecord(root, host), uninstall: () => uninstallHost(root, host) };
      steps[order[0]]();
      assert.match(readFileSync(join(root, CONFIGS[host]), 'utf8'), /C:\\\\\\\\p/, 'the path is written escaped');
      for (const name of order.slice(1)) steps[name]();
      assert.equal(status(root), '', `${host} ${order.join(' ')}`);
      assert.equal(existsSync(join(root, CONFIGS[host])), false, `${host} ${order.join(' ')}`);
    }
  }
});

test('a message with no usable cwd is judged in the folder the hook runs in', (t) => {
  const root = gitProject(t);
  cli(root, 'install', 'gemini');
  const send = (cwd, rel, where = root) => {
    const message = { hook_event_name: 'BeforeTool', tool_name: 'write_file', tool_input: { file_path: rel, content: 'x' }, ...(cwd === undefined ? {} : { cwd }) };
    return spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/hook.mjs', import.meta.url)), '--host', 'gemini'], { input: JSON.stringify(message), encoding: 'utf8', cwd: where });
  };
  for (const cwd of ['', undefined, null]) {
    assert.equal(send(cwd, '.phaseproof/approvals/x.json').status, 2, String(cwd));
    assert.equal(send(cwd, 'src/a.js').status, 2, `${cwd} closed code`);
  }
  assert.equal(send('', 'docs/a.md').status, 0);
  const outside = tempProject(t);
  assert.equal(send('', '.phaseproof/approvals/x.json', outside).status, 0);
});
