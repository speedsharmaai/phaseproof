import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { cli, cliAsync, fakeTool, gitProject } from './helpers.mjs';

// Each tool is driven the way the tool would: read the hook entry that `install` wrote, check the
// tool name against the matcher it declares, then run its command with the saved message on stdin.
const TOOLS = {
  copilot: { entry: (c) => c.hooks.preToolUse[0], name: (m) => m.toolName ?? m.tool_name, matches: (e, n) => new RegExp(`^(?:${e.matcher})$`).test(n), command: (e) => e.bash, refusedCode: 2 },
  gemini: { entry: (c) => c.hooks.BeforeTool[0], name: (m) => m.tool_name, matches: (e, n) => new RegExp(e.matcher).test(n), command: (e) => e.hooks[0].command, refusedCode: 2 },
  antigravity: { entry: (c) => c.phaseproof.PreToolUse[0], name: (m) => m.toolCall.name, matches: (e, n) => new RegExp(e.matcher).test(n), command: (e) => e.hooks[0].command, refusedCode: 0 },
};
const CONFIG = { copilot: '.github/hooks/phaseproof.json', gemini: '.gemini/settings.json', antigravity: '.agents/hooks.json' };

const fixture = (host) => JSON.parse(readFileSync(new URL(`./fixtures/hosts/${host}/messages.json`, import.meta.url), 'utf8')).messages;

export function runHook(root, host, name) {
  const tool = TOOLS[host];
  const message = JSON.parse(JSON.stringify(fixture(host)[name]).replaceAll('{ROOT}', root.replace(/\\/g, '\\\\')));
  const entry = tool.entry(JSON.parse(readFileSync(join(root, CONFIG[host]), 'utf8')));
  assert.ok(tool.matches(entry, tool.name(message)), `${host}: the installed matcher does not cover ${tool.name(message)}`);
  const r = spawnSync(tool.command(entry), { input: JSON.stringify(message), shell: true, encoding: 'utf8', cwd: root });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

async function project(t, host, { approve = false } = {}) {
  const tool = fakeTool(t);
  const root = gitProject(t, { providers: { claude: { kind: 'command', command: tool.command, input: 'stdin' } } });
  const r = cli(root, 'install', host);
  assert.equal(r.code, 0, r.err);
  if (approve) {
    assert.equal(cli(root, 'allow', 'claude').code, 0);
    assert.equal((await cliAsync(root, 'review', 'docs')).code, 0);
    const a = cli(root, 'approve', '01');
    assert.equal(a.code, 0, a.err);
  }
  return root;
}

const reasonOf = (host, r) => (host === 'antigravity' ? JSON.parse(r.out).reason : host === 'copilot' ? JSON.parse(r.out).permissionDecisionReason : r.err);

for (const host of Object.keys(TOOLS)) {
  test(`${host}: a code write is refused before approval`, async (t) => {
    const root = await project(t, host);
    const r = runHook(root, host, 'write-code');
    assert.equal(r.code, TOOLS[host].refusedCode, r.err);
    assert.match(reasonOf(host, r), /phase 01 is not approved/);
    assert.doesNotMatch(reasonOf(host, r), /Claude|Read tool|\/phaseproof:/);
    if (host === 'antigravity') assert.equal(JSON.parse(r.out).decision, 'deny');
    if (host === 'copilot') assert.equal(JSON.parse(r.out).permissionDecision, 'deny');
    if (host === 'gemini') assert.equal(r.out, '');
  });

  test(`${host}: the same write is allowed after approval`, async (t) => {
    const root = await project(t, host, { approve: true });
    const r = runHook(root, host, 'write-code');
    assert.deepEqual([r.code, r.out, r.err], [0, '', '']);
  });

  test(`${host}: a docs write is allowed before approval`, async (t) => {
    const root = await project(t, host);
    const r = runHook(root, host, 'write-docs');
    assert.deepEqual([r.code, r.out, r.err], [0, '', '']);
  });
}

test('devin is not built: its reference prints no file-write message, and the saved folder says so', () => {
  const folder = new URL('./fixtures/hosts/devin/', import.meta.url);
  assert.ok(existsSync(new URL('note.md', folder)) && existsSync(new URL('messages.json', folder)));
  assert.match(readFileSync(new URL('note.md', folder), 'utf8'), /not supported yet/);
  assert.deepEqual(Object.keys(fixture('devin')), ['shell']);
});
