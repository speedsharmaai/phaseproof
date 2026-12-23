// The starting points of the cases, and the messages the five tools send to a hook.
import { storedProject } from './stored.mjs';

export const PASS = 'VERDICT: PASS\n\n## Findings\n- [minor] README.md:3 a typo\n';
export const FAIL = 'VERDICT: FAIL\n\n## Findings\n- [blocker] src/logout.js:1 no test\n';
export const HOSTS = ['claude', 'codex', 'copilot', 'gemini', 'antigravity'];
export const CHECK = "const { existsSync } = require('node:fs');\n\nif (existsSync('src/broken.js')) {\n  console.error('src/broken.js is still here');\n  process.exit(1);\n}\nconsole.log('check passed');\n";

export const approved = storedProject;

export const empty = () => {};

export function gitRepo(box) {
  box.initGit();
  box.put('src/a.js', 'export const a = 1;\n');
  box.commit('first');
}

// Tracked and planned, not approved: code is closed.
export function planned(box, { config = {}, scope = '' } = {}) {
  box.initGit();
  box.put('.phaseproof/config.json', { checks: ['node tools/check.cjs'], ...config });
  box.put('.phaseproof/state.json', { version: 1, phase: '01' });
  box.put('.phaseproof/reviews/phase-01-docs.md', PASS);
  box.put('phases/phase-01-auth/scope.md', `# Phase 01 - auth\n\n**Goal:** log in\n\n**Done when:** a user can log in\n\n${scope}`);
  box.put('phases/phase-01-auth/tasks.md', '# Tasks\n\n- [ ] log in\n');
  box.put('tools/check.cjs', CHECK);
  box.put('src/a.js', 'export const a = 1;\n');
  box.commit('plan');
}

// Each case is one step or more; these build the steps.
export const cli = (...args) => ({ script: 'scripts/phaseproof.mjs', args });
export const bin = (...args) => ({ script: 'bin/phaseproof.mjs', args });
export const change = (says, fn) => ({ says, change: fn });
export const write = (rel, content) => change(`write ${rel}`, (box) => box.put(rel, content));

const argsFor = (host) => (host === 'claude' ? [] : ['--host', host]);
// Claude Code names the project in the environment as well as in the message.
const envFor = (box, host) => (host === 'claude' ? { CLAUDE_PROJECT_DIR: box.project } : {});

export function hook(box, file, host, message) {
  const stdin = typeof message === 'string' ? message : JSON.stringify(message);
  return { script: `scripts/${file}.mjs`, args: argsFor(host), env: envFor(box, host), stdin };
}

const patch = (rel) => `*** Begin Patch\n*** Add File: ${rel}\n+x\n*** End Patch`;

export function writeMessage(box, host, rel, { id = 'call-1', event = 'PreToolUse' } = {}) {
  const file = box.path(rel);
  const base = { cwd: box.project };
  const claude = { ...base, hook_event_name: event, session_id: 'session-1', tool_use_id: id };
  if (host === 'claude') return { ...claude, tool_name: 'Write', tool_input: { file_path: file, content: 'x\n' } };
  if (host === 'codex') return { ...claude, tool_name: 'apply_patch', tool_input: { command: patch(rel) } };
  if (host === 'copilot') return { ...base, toolName: 'create', toolArgs: JSON.stringify({ path: file, file_text: 'x\n' }) };
  if (host === 'gemini') return { ...base, hook_event_name: 'BeforeTool', tool_name: 'write_file', tool_input: { file_path: file, content: 'x\n' } };
  return { ...base, hookEventName: event, toolCall: { id, name: 'write_file', args: { Path: file, Content: 'x\n' } } };
}

export function shellMessage(box, host, command, { id = 'call-1', event = 'PreToolUse' } = {}) {
  const base = { cwd: box.project };
  const claude = { ...base, hook_event_name: event, session_id: 'session-1', tool_use_id: id };
  if (host === 'claude' || host === 'codex') return { ...claude, tool_name: 'Bash', tool_input: { command } };
  if (host === 'copilot') return { ...base, toolName: 'bash', toolArgs: { command } };
  if (host === 'gemini') return { ...base, hook_event_name: 'BeforeTool', tool_name: 'run_shell_command', tool_input: { command } };
  return { ...base, hookEventName: event, toolCall: { id, name: 'run_command', args: { CommandLine: command } } };
}
