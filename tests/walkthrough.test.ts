import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  claudeCommands,
  cloneCommand,
  codexCommands,
  events,
  gateRefused,
  hasScreens,
  initStep,
  loadedPlugins,
  linkSteps,
  parseArgs,
  pluginArgs,
  shellCommand,
  signInEnv,
  skipReason,
  slashCommand,
  toolResults,
} from './e2e/readme-walkthrough';
import { textValue } from '../src/kernel';

const README =
  '```\n/plugin marketplace add o/r\n/plugin install p@p\n```\n\n```\n/phaseproof:kickoff a tracker    (note)\n/phaseproof:phase 01 sign-in     scope\n/phaseproof:design 01            screens\n/phaseproof:approve 01           you\n```\n\n```\ngit clone https://github.com/speedsharmaai/phaseproof ~/phaseproof\nln -s ~/phaseproof/bin/phaseproof.mjs ~/.local/bin/phaseproof    # once\ncd your-project && phaseproof init && phaseproof install codex\nphaseproof allow claude        # the owner\n```\n';

test('the commands are read out of the README code blocks, without their notes', () => {
  assert.deepEqual(claudeCommands(README), {
    add: '/plugin marketplace add o/r',
    install: '/plugin install p@p',
    kickoff: '/phaseproof:kickoff a tracker',
    phase: '/phaseproof:phase 01 sign-in',
    design: '/phaseproof:design 01',
    approve: '/phaseproof:approve 01',
  });
  assert.equal(codexCommands(README).allow, 'phaseproof allow claude');
  assert.equal(
    codexCommands(README).link,
    'ln -s ~/phaseproof/bin/phaseproof.mjs ~/.local/bin/phaseproof',
  );
  assert.equal(slashCommand('/a b    c'), '/a b');
  assert.equal(shellCommand('x "#"  # note'), 'x "#"');
});

test('each /plugin command may sit in a code block of its own', () => {
  const split = README.replace(
    '/plugin marketplace add o/r\n/plugin install p@p',
    '/plugin marketplace add o/r\n```\n\n```\n/plugin install p@p',
  );
  assert.deepEqual(claudeCommands(split), claudeCommands(README));
  assert.throws(
    () => claudeCommands(split.replace('/plugin install p@p', '/x')),
    /no code block with "\/plugin install"/,
  );
});

test("the README's mkdir line runs between the clone and the link, and only under the run's own home", () => {
  const made = README.replace('ln -s ', 'mkdir -p ~/.local/bin\nln -s ');
  assert.equal(codexCommands(README).mkdir, null);
  assert.equal(codexCommands(made).mkdir, 'mkdir -p ~/.local/bin');
  assert.equal(
    codexCommands(README.replace('ln -s ', 'mkdir -p /usr/local/x\nln -s ')).mkdir,
    null,
  );
  const { clone, link } = codexCommands(made);
  assert.deepEqual(linkSteps(codexCommands(made), null), [clone, 'mkdir -p ~/.local/bin', link]);
  assert.deepEqual(linkSteps(codexCommands(README), null), [clone, link]);
});

test('a README without a command block fails with the missing command named', () => {
  assert.throws(() => claudeCommands('# nothing'), /no code block with "\/plugin marketplace add"/);
  assert.throws(
    () => codexCommands(README.replace('install codex', 'install x')),
    /"git clone" and "install codex"/,
  );
  assert.throws(
    () => claudeCommands(README.replace('/phaseproof:approve', '/x')),
    /no line starting "\/phaseproof:approve "/,
  );
});

test('--source replaces the marketplace and the clone address, and nothing else', () => {
  assert.deepEqual(pluginArgs('/plugin marketplace add o/r', '/tmp/x'), [
    'plugin',
    'marketplace',
    'add',
    '/tmp/x',
  ]);
  assert.deepEqual(pluginArgs('/plugin marketplace add o/r', null), [
    'plugin',
    'marketplace',
    'add',
    'o/r',
  ]);
  assert.deepEqual(pluginArgs('/plugin install p@p', '/tmp/x'), ['plugin', 'install', 'p@p']);
  assert.equal(
    cloneCommand('git clone https://github.com/speedsharmaai/phaseproof ~/p', '/a $& b'),
    'git clone "/a $& b" ~/p',
  );
  assert.equal(cloneCommand('git clone u', null), 'git clone u');
});

const stream = (result: object) =>
  [
    {
      type: 'system',
      subtype: 'init',
      plugins: [
        { name: 'phaseproof', path: '/p' },
        { name: 'other', path: '/o' },
      ],
    },
    { type: 'user', message: { content: [result] } },
  ]
    .map((e) => JSON.stringify(e))
    .join('\nnot json\n');

test("only phaseproof's own refusal counts, and the loaded plugin is read from the session", () => {
  const refusal = {
    type: 'tool_result',
    is_error: true,
    content: [
      { type: 'text', text: 'phaseproof: phase 01 is not approved, so code stays closed.' },
    ],
  };
  assert.equal(gateRefused(events(stream(refusal))), true);
  assert.equal(
    gateRefused(
      events(
        stream({
          type: 'tool_result',
          is_error: true,
          content: 'Claude requested permissions to write',
        }),
      ),
    ),
    false,
  );
  assert.equal(gateRefused(events(stream({ ...refusal, is_error: false }))), false);
  assert.equal(toolResults(events(stream(refusal))).length, 1);
  assert.deepEqual(loadedPlugins(events(stream(refusal))), ['/p']);
  assert.deepEqual(loadedPlugins([]), []);
});

test('keys and agent variables from the calling shell are left out of the run', () => {
  assert.deepEqual(
    signInEnv({ PATH: 'p', ANTHROPIC_API_KEY: 'x', anthropic_base_url: 'y', CLAUDECODE: '1' }),
    { PATH: 'p' },
  );
});

test('a tool that is missing or signed out is skipped with the reason', () => {
  type Answer = { readonly status: number; readonly stdout?: string };
  const exec = (answers: Record<string, Answer>) => (_cmd: string, args: readonly string[]) =>
    answers[textValue(args[0])] ?? { status: 1, stdout: '' };
  assert.equal(skipReason('claude', exec({})), 'claude is not installed');
  assert.equal(
    skipReason(
      'claude',
      exec({ '--version': { status: 0 }, auth: { status: 0, stdout: '{"loggedIn":true}' } }),
    ),
    null,
  );
  assert.equal(
    skipReason(
      'claude',
      exec({ '--version': { status: 0 }, auth: { status: 0, stdout: '{"loggedIn":false}' } }),
    ),
    'claude is not signed in',
  );
  assert.match(textValue(skipReason('claude', exec({ '--version': { status: 0 } }))), /no answer/);
  assert.equal(skipReason('codex', exec({ '--version': { status: 0 } })), 'codex is not signed in');
  assert.equal(
    skipReason('codex', exec({ '--version': { status: 0 }, login: { status: 0 } })),
    null,
  );
});

test("the init step is the README's own, checks and all", () => {
  assert.equal(
    initStep('cd your-project && phaseproof init --check "npm test" && phaseproof install codex'),
    'phaseproof init --check "npm test"',
  );
  assert.throws(
    () => initStep('cd your-project && phaseproof install codex'),
    /has no "phaseproof init"/,
  );
});

test('a phase with screens is told from one without, by its own folder', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pp-screens-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ['phase-01-a', 'phase-02-b'])
    mkdirSync(join(dir, 'phases', name), { recursive: true });
  writeFileSync(join(dir, 'phases/phase-02-b/screens.md'), '# Screens\n');
  assert.equal(hasScreens(dir, '01'), false);
  assert.equal(hasScreens(dir, '02'), true);
});

test('the arguments are checked', () => {
  assert.equal(parseArgs(['--source', 'o/r', '--only', 'codex']).source, 'o/r');
  assert.throws(() => parseArgs(['--only', 'x']), /claude or codex/);
  assert.throws(() => parseArgs(['--source']), /incomplete/);
});
