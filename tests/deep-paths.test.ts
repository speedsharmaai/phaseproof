// A path written in a document can be far longer than any folder tree. The gate has to stay shut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isRecord, textValue } from '../src/kernel';
import { dig, must } from './guards';
import { approvedProject, cli, parsed, tempProject } from './helpers';

const HOOK = fileURLToPath(new URL('../scripts/hook.mjs', import.meta.url));
const DEEP = 'a/'.repeat(50_000);

const CALLS: Record<string, (root: string, file: string) => object> = {
  claude: (root: string, file: string) => ({
    tool_name: 'Write',
    tool_input: { file_path: join(root, file), content: 'x' },
  }),
  codex: (root: string, file: string) => ({
    tool_name: 'apply_patch',
    tool_input: { command: `*** Begin Patch\n*** Add File: ${file}\n+x\n*** End Patch` },
  }),
};

const hook = (root: string, host: string, file: string) => {
  const call = { hook_event_name: 'PreToolUse', cwd: root, ...must(CALLS[host])(root, file) };
  const env = { ...process.env, CLAUDE_PROJECT_DIR: root };
  const input = JSON.stringify(call);
  return spawnSync(process.execPath, [HOOK, '--host', host], { input, env, encoding: 'utf8' });
};

// Both hosts are answered in the same shape. Anything else on stdout, or nothing, is not a denial.
const denial = (result: ReturnType<typeof hook>) => {
  const answer = dig(parsed(result.stdout, isRecord), 'hookSpecificOutput');
  assert.equal(dig(answer, 'permissionDecision'), 'deny');
  return textValue(dig(answer, 'permissionDecisionReason'));
};

for (const host of Object.keys(CALLS)) {
  test(`${host}: a very deep locked test path in scope.md leaves the gate shut`, (t) => {
    const root = approvedProject(t);
    const line = `\n**Locked tests:** /${DEEP}t.test.js\n`;
    appendFileSync(join(root, 'phases/phase-01-auth/scope.md'), line);
    const result = hook(root, host, 'src/a.js');
    assert.match(denial(result), /scope/i);
  });

  test(`${host}: the same path with a NUL in it is given up at the NUL, not asked about part by part`, (t) => {
    const root = approvedProject(t);
    const line = `\n**Locked tests:** /x\0y/${'a/'.repeat(200_000)}t.test.js\n`;
    appendFileSync(join(root, 'phases/phase-01-auth/scope.md'), line);
    const started = process.hrtime.bigint();
    assert.match(denial(hook(root, host, 'src/a.js')), /scope/i);
    // A host waits 10 seconds for the hook, and then lets the write through.
    assert.ok(process.hrtime.bigint() - started < 5_000_000_000n);
  });

  test(`${host}: a write to a very deep path inside a closed project is denied`, (t) => {
    const root = tempProject(t);
    cli(root, 'init', '--check', 'node -e 0');
    const result = hook(root, host, `${DEEP}x.js`);
    assert.match(denial(result), /^phaseproof: /);
  });
}
