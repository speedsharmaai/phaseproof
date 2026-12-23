// All four hook files, for each tool, with an allowed, a refused, a broken and an empty input.
import { FAIL, HOSTS, PASS, approved, change, cli, hook, planned, shellMessage, write, writeMessage } from '../lib/projects.mjs';

const BROKEN = 'not json {';
const OWNER = 'node scripts/phaseproof.mjs approve 01';
const SHELL = 'echo x > src/new.js';
const stopped = (box) => ({ cwd: box.project, hook_event_name: 'Stop', stop_hook_active: false });
const started = (box, source = 'startup') => ({ cwd: box.project, hook_event_name: 'SessionStart', session_id: 'session-1', source });

const one = (name, prepare, steps) => ({ name, prepare, steps });

function shellRound(box, host, id = 'call-1') {
  return [
    hook(box, 'hook', host, shellMessage(box, host, SHELL, { id })),
    write('src/new.js', 'export const b = 2;\n'),
    hook(box, 'post', host, shellMessage(box, host, SHELL, { id, event: 'PostToolUse' })),
  ];
}

function matrix(host) {
  const messageCases = ['hook', 'post', 'stop', 'session'].flatMap((file) => [
    one(`${file}: broken input`, planned, (box) => [hook(box, file, host, BROKEN)]),
    one(`${file}: empty input`, planned, (box) => [hook(box, file, host, '')]),
  ]);
  return [
    one('hook: allowed write', approved, (box) => [hook(box, 'hook', host, writeMessage(box, host, 'src/logout.js'))]),
    one('hook: refused write', planned, (box) => [hook(box, 'hook', host, writeMessage(box, host, 'src/new.js'))]),
    one('hook: allowed shell command', approved, (box) => [hook(box, 'hook', host, shellMessage(box, host, 'git status'))]),
    one('hook: refused owner command in the shell', planned, (box) => [hook(box, 'hook', host, shellMessage(box, host, OWNER))]),
    one('post: allowed, code is open', approved, (box) => shellRound(box, host)),
    one('post: refused, a shell command wrote closed code', planned, (box) => shellRound(box, host)),
    one('stop: allowed', approved, (box) => [hook(box, 'stop', host, stopped(box))]),
    one('stop: refused after a failed check', approved, (box) => [
      write('src/broken.js', 'broken\n'),
      cli('check'),
      hook(box, 'stop', host, stopped(box)),
      hook(box, 'stop', host, stopped(box)),
    ]),
    one('stop: a stop that is already being handled is let through, before any reminder', approved, (box) => [
      write('src/broken.js', 'broken\n'),
      cli('check'),
      hook(box, 'stop', host, { ...stopped(box), stop_hook_active: true }),
      hook(box, 'stop', host, stopped(box)),
    ]),
    one('session: code open', approved, (box) => [hook(box, 'session', host, started(box))]),
    one('session: code closed', planned, (box) => [hook(box, 'session', host, started(box))]),
    ...messageCases,
  ];
}

const agent = (box, type) => ({ cwd: box.project, hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'call-2', tool_input: { subagent_type: type, description: 'd', prompt: 'p' } });

const after = (box, rel) => hook(box, 'post', 'claude', writeMessage(box, 'claude', rel, { event: 'PostToolUse' }));

const refusedWrite = (rel) => one(`hook: refused write of ${rel}`, approved, (box) => [hook(box, 'hook', 'claude', writeMessage(box, 'claude', rel))]);

const claudeOnly = [
  refusedWrite('tests/logout.test.cjs'),
  refusedWrite('.phaseproof/gates/phase-02.json'),
  one('hook: refused shell command that names a record', approved, (box) => [hook(box, 'hook', 'claude', shellMessage(box, 'claude', 'cat .phaseproof/state.json'))]),
  one('hook: an owner command without the file name is read by the shell reader', planned, (box) => [
    hook(box, 'hook', 'claude', shellMessage(box, 'claude', 'phaseproof approve 01')),
    hook(box, 'hook', 'claude', shellMessage(box, 'claude', "node scripts/phaseproof.mjs appr''ove 01")),
    hook(box, 'hook', 'claude', shellMessage(box, 'claude', 'sh -c "phaseproof allow ollama"')),
  ]),
  one('hook: refused online run', approved, (box) => [hook(box, 'hook', 'claude', shellMessage(box, 'claude', 'node scripts/phaseproof.mjs sim run --online'))]),
  one('hook: scope changed since approval', approved, (box) => [
    write('phases/phase-02-logout/scope.md', '# Phase 02 - logout\n\n**Goal:** more\n'),
    hook(box, 'hook', 'claude', writeMessage(box, 'claude', 'src/logout.js')),
  ]),
  one('hook: role applied to an agent start', approved, (box) => [hook(box, 'hook', 'claude', agent(box, 'phaseproof:builder'))]),
  one('hook: another agent is left alone', approved, (box) => [hook(box, 'hook', 'claude', agent(box, 'general-purpose'))]),
  one('hook: a bound fact is noted once a session', approved, (box) => [
    hook(box, 'hook', 'claude', writeMessage(box, 'claude', 'src/login.js')),
    hook(box, 'hook', 'claude', writeMessage(box, 'claude', 'src/login.js')),
  ]),
  one('post: a failed shell command wrote closed code', planned, (box) => [
    hook(box, 'hook', 'claude', shellMessage(box, 'claude', SHELL)),
    write('src/a.js', 'export const a = 2;\n'),
    hook(box, 'post', 'claude', shellMessage(box, 'claude', SHELL, { event: 'PostToolUseFailure' })),
  ]),
  one('post: a saved code review and an edit are recorded', approved, (box) => [
    write('.phaseproof/reviews/phase-02-code.md', PASS),
    after(box, '.phaseproof/reviews/phase-02-code.md'),
    after(box, 'src/logout.js'),
  ]),
  one('session: failed checks and review blockers are repeated', approved, (box) => [
    write('.phaseproof/reviews/phase-02-code.md', FAIL),
    write('src/broken.js', 'broken\n'),
    cli('check'),
    after(box, 'src/broken.js'),
    change('date the review before the edit', (b) => b.backdate('.phaseproof/reviews/phase-02-code.md')),
    hook(box, 'session', 'claude', started(box, 'compact')),
  ]),
  one('session: blocked', approved, (box) => [
    write('.phaseproof/reviews/phase-02-code.md', FAIL),
    cli('block'),
    hook(box, 'session', 'claude', started(box, 'clear')),
  ]),
];

export default Object.fromEntries(HOSTS.map((host) => [`hooks-${host}`, host === 'claude' ? [...matrix(host), ...claudeOnly] : matrix(host)]));
