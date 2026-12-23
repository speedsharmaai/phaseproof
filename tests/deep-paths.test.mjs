// A path written in a document can be far longer than any folder tree. The gate has to stay shut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { approvedProject, cli, tempProject } from './helpers.mjs';

const HOOK = fileURLToPath(new URL('../scripts/hook.mjs', import.meta.url));
const DEEP = 'a/'.repeat(50_000);

const CALLS = {
  claude: (root, file) => ({
    tool_name: 'Write',
    tool_input: { file_path: join(root, file), content: 'x' },
  }),
  codex: (root, file) => ({
    tool_name: 'apply_patch',
    tool_input: { command: `*** Begin Patch\n*** Add File: ${file}\n+x\n*** End Patch` },
  }),
};

const hook = (root, host, file) => {
  const call = { hook_event_name: 'PreToolUse', cwd: root, ...CALLS[host](root, file) };
  const env = { ...process.env, CLAUDE_PROJECT_DIR: root };
  const input = JSON.stringify(call);
  return spawnSync(process.execPath, [HOOK, '--host', host], { input, env, encoding: 'utf8' });
};

for (const host of Object.keys(CALLS)) {
  test(`${host}: a very deep locked test path in scope.md leaves the gate shut`, (t) => {
    const root = approvedProject(t);
    const line = `\n**Locked tests:** /${DEEP}t.test.js\n`;
    appendFileSync(join(root, 'phases/phase-01-auth/scope.md'), line);
    const result = hook(root, host, 'src/a.js');
    assert.match(result.stdout + result.stderr, /scope/i);
    assert.match(result.stdout + result.stderr, /deny|changed/i);
  });

  test(`${host}: a write to a very deep path inside a closed project is denied`, (t) => {
    const root = tempProject(t);
    cli(root, 'init', '--check', 'node -e 0');
    const result = hook(root, host, `${DEEP}x.js`);
    assert.match(result.stdout + result.stderr, /phaseproof|phase/i);
  });
}
