import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { respond } from '../src/cli/io/pre-tool';
import { doctor } from '../src/install/io';
import { readHistory, recordHistory } from '../src/reviews/io';
import { configChanged, configHash, loadConfig } from '../src/phase/io';
import { ppPath } from '../src/phase';
import { readJson, writeJson } from '../src/kernel/io';
import {
  DEFAULTS,
  EFFORTS,
  MODELS,
  PRESETS,
  ROLES,
  differsFromDefaults,
  formatRoles,
  resolveRoles,
  roleForAgent,
  weakReviewerNote,
} from '../src/phase';
import { appliedFor, loadRoles, roleCall } from '../src/phase/io';
import { approvedProject, cli, PASS, put, tempProject, range } from './helpers';
import { textValue } from '../src/kernel';

const HOOK = fileURLToPath(new URL('../scripts/hook.mjs', import.meta.url));
const HOOKS_JSON = fileURLToPath(new URL('../hooks/hooks.json', import.meta.url));
const setRoles = (root: string, roles) =>
  writeJson(ppPath(root, 'config.json'), { ...readJson(ppPath(root, 'config.json'), {}), roles });

const redone: string[] = [];
function redoDocs(root: string) {
  respond(agentStart(root, 'phaseproof:doc-reviewer'), '');
  const file = join(root, '.phaseproof/reviews/phase-01-docs.md');
  put(
    root,
    '.phaseproof/reviews/phase-01-docs.md',
    `VERDICT: PASS\n\n## Findings\n- [minor] pass ${redone.push(root)}\n`,
  );
  recordHistory(root, file);
}
const approve = (root: string) => {
  redoDocs(root);
  return cli(root, 'approve', '01');
};

function trackedProject(t: TestContext) {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  return root;
}

test('the seven roles, four models and five efforts', () => {
  assert.deepEqual(ROLES, [
    'researcher',
    'explorer',
    'builder',
    'doc-reviewer',
    'design-reviewer',
    'code-reviewer',
    'ship-verifier',
  ]);
  assert.deepEqual(MODELS, ['haiku', 'sonnet', 'opus', 'fable']);
  assert.deepEqual(EFFORTS, ['low', 'medium', 'high', 'xhigh', 'max']);
  for (const name of ROLES) {
    assert.ok(MODELS.includes(DEFAULTS[name].model), name);
    assert.ok(EFFORTS.includes(DEFAULTS[name].effort), name);
  }
  assert.notEqual(DEFAULTS.builder.model, 'fable');
});

test('no roles section gives the seven defaults and counts as absent', (t) => {
  const root = trackedProject(t);
  const roles = loadRoles(root);
  assert.equal(roles.present, false);
  assert.deepEqual(roles.problems, []);
  assert.equal(roles.table.length, 7);
  assert.ok(
    roles.table.every(
      (r) =>
        r.source === 'default' &&
        r.model === DEFAULTS[r.role].model &&
        r.effort === DEFAULTS[r.role].effort,
    ),
  );
});

test('one overridden role changes only that row', (t) => {
  const root = trackedProject(t);
  setRoles(root, { 'code-reviewer': { model: 'haiku' } });
  const { present, table, problems } = loadRoles(root);
  assert.equal(present, true);
  assert.deepEqual(problems, []);
  const changed = table.filter((r) => r.source === 'config');
  assert.deepEqual(
    changed.map((r) => r.role),
    ['code-reviewer'],
  );
  assert.equal(changed[0]?.model, 'haiku');
  assert.equal(changed[0]?.effort, DEFAULTS['code-reviewer'].effort);
  assert.deepEqual(
    differsFromDefaults(table).map((r) => r.role),
    ['code-reviewer'],
  );
});

test('an empty roles section is present and all defaults', (t) => {
  const root = trackedProject(t);
  setRoles(root, {});
  const roles = loadRoles(root);
  assert.equal(roles.present, true);
  assert.deepEqual(differsFromDefaults(roles.table), []);
});

test('problems name the exact key', () => {
  const keys = (raw) => resolveRoles(raw).problems.map((p) => p.key);
  assert.deepEqual(keys({ 'code-reviewer': { model: 'gpt' } }), ['roles.code-reviewer.model']);
  assert.deepEqual(keys({ 'code-reviewer': { model: 'claude-opus-5-5' } }), [
    'roles.code-reviewer.model',
  ]);
  assert.deepEqual(keys({ builder: { effort: 'extreme' } }), ['roles.builder.effort']);
  assert.deepEqual(keys({ janitor: { model: 'haiku' } }), ['roles.janitor']);
  assert.deepEqual(keys({ builder: 'opus' }), ['roles.builder']);
  assert.deepEqual(keys({ builder: { modle: 'opus' } }), ['roles.builder.modle']);
  assert.deepEqual(keys('opus'), ['roles']);
  assert.deepEqual(keys(['opus']), ['roles']);
  assert.match(
    textValue(resolveRoles({ builder: { model: 'claude-opus-5-5' } }).problems[0]?.message),
    /aliases only/,
  );
});

test('a bad value falls back to the default in the table', () => {
  const row = resolveRoles({ builder: { model: 'gpt', effort: 'max' } }).table.find(
    (r) => r.role === 'builder',
  );
  assert.equal(row?.model, DEFAULTS.builder.model);
  assert.equal(row?.effort, 'max');
});

test('presets: lean stays on sonnet or below, max builds on opus and reviews on fable', () => {
  assert.deepEqual(Object.keys(PRESETS), ['default', 'lean', 'max']);
  for (const preset of Object.values(PRESETS)) {
    assert.deepEqual(Object.keys(preset), ROLES);
    assert.deepEqual(resolveRoles(preset).problems, []);
  }
  assert.ok(
    Object.values(PRESETS.lean).every((r) => MODELS.indexOf(r.model) <= MODELS.indexOf('sonnet')),
  );
  assert.equal(PRESETS.max.builder.model, 'opus');
  for (const name of ['doc-reviewer', 'design-reviewer', 'code-reviewer'])
    assert.equal(PRESETS.max[name].model, 'fable');
  assert.deepEqual(PRESETS.default, DEFAULTS);
});

test('an approval made before this phase still counts as unchanged', (t) => {
  const root = approvedProject(t);
  const file = ppPath(root, 'approvals', 'phase-01.json');
  const { checks, docPaths } = loadConfig(root);
  const before = createHash('sha256').update(JSON.stringify({ checks, docPaths })).digest('hex');
  writeJson(file, { ...readJson(file, {}), configHash: before });
  assert.equal(configHash(root), before, '0.9.1 hashed exactly checks and docPaths');
  assert.equal(configChanged(root, '01'), false);
  cli(root, 'roles', 'set', 'builder', 'opus');
  assert.equal(configChanged(root, '01'), true);
});

test('the hash covers the resolved table, and only with a roles section', (t) => {
  const root = trackedProject(t);
  const plain = configHash(root);
  setRoles(root, {});
  const empty = configHash(root);
  assert.notEqual(empty, plain);
  setRoles(root, { builder: { model: 'sonnet', effort: 'medium' } });
  assert.equal(configHash(root), empty, 'writing a default out in full changes nothing');
  setRoles(root, { 'code-reviewer': { model: 'haiku' } });
  assert.notEqual(configHash(root), empty);
});

test('formatRoles aligns the columns', () => {
  const lines = formatRoles(
    resolveRoles({ 'code-reviewer': { model: 'fable', effort: 'high' } }).table,
  ).split('\n');
  assert.equal(lines.length, 8);
  assert.match(textValue(lines[0]), /^role\s+model\s+effort\s+source$/);
  assert.match(
    textValue(lines.find((l) => l.startsWith('code-reviewer'))),
    /^code-reviewer\s+fable\s+high\s+config$/,
  );
  assert.equal(new Set(lines.map((l) => l.indexOf('  ') > 0)).size, 1);
});

test('weakReviewerNote names reviewers below the builder', () => {
  assert.equal(weakReviewerNote(resolveRoles({}).table), null);
  assert.equal(weakReviewerNote(resolveRoles(PRESETS.lean).table), null);
  const note = weakReviewerNote(
    resolveRoles({ builder: { model: 'opus' }, 'code-reviewer': { model: 'sonnet' } }).table,
  );
  assert.match(textValue(note), /code-reviewer \(sonnet\) is on a lower tier than the builder \(opus\)/);
  assert.match(
    textValue(weakReviewerNote(resolveRoles({ 'doc-reviewer': { model: 'haiku' } }).table)),
    /doc-reviewer \(haiku\)/,
  );
});

test('roles prints all seven with their source', (t) => {
  const root = trackedProject(t);
  const r = cli(root, 'roles');
  assert.equal(r.code, 0);
  const lines = r.out.split('\n');
  assert.equal(lines.length, 8);
  for (const name of ROLES)
    assert.match(
      r.out,
      new RegExp(
        `^${name}\\s+${DEFAULTS[name].model}\\s+${DEFAULTS[name].effort}\\s+default$`,
        'm',
      ),
    );
  assert.equal(
    existsSync(ppPath(root, 'config.json')) && readJson(ppPath(root, 'config.json'), {}).roles,
    undefined,
    'printing writes nothing',
  );
});

test('roles set writes the one key and prints the row', (t) => {
  const root = trackedProject(t);
  const r = cli(root, 'roles', 'set', 'code-reviewer', 'fable', '--effort', 'high');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^code-reviewer\s+fable\s+high\s+config$/m);
  assert.deepEqual(readJson(ppPath(root, 'config.json'), {}).roles, {
    'code-reviewer': { model: 'fable', effort: 'high' },
  });
  assert.match(cli(root, 'roles').out, /^code-reviewer\s+fable\s+high\s+config$/m);
  assert.deepEqual(
    readJson(ppPath(root, 'config.json'), {}).checks,
    ['node -e "process.exit(0)"'],
    'checks are kept',
  );
});

test('roles set keeps an earlier effort and accepts the flag before the role', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'set', 'builder', 'sonnet', '--effort', 'xhigh');
  assert.match(
    cli(root, 'roles', 'set', 'builder', 'opus').out,
    /^builder\s+opus\s+xhigh\s+config$/m,
  );
  assert.match(
    cli(root, 'roles', 'set', '--effort', 'low', 'explorer', 'haiku').out,
    /^explorer\s+haiku\s+low\s+config$/m,
  );
});

test('roles set refuses what it cannot write and leaves the config alone', (t) => {
  const root = trackedProject(t);
  const before = readFileSync(ppPath(root, 'config.json'), 'utf8');
  for (const [args, text] of [
    [['set', 'janitor', 'haiku'], /janitor is not a role/],
    [['set', 'builder', 'gpt'], /gpt is not a model/],
    [['set', 'builder', 'claude-opus-5-5'], /aliases only/],
    [['set', 'builder', 'opus', '--effort', 'extreme'], /extreme is not an effort/],
    [['set', 'builder', 'opus', '--effort'], /--effort needs a level/],
    [['set', 'builder'], /usage/],
    [['preset', 'turbo'], /usage/],
    [['rename'], /usage/],
  ]) {
    const r = cli(root, 'roles', ...args);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.err, text, args.join(' '));
  }
  assert.equal(readFileSync(ppPath(root, 'config.json'), 'utf8'), before);
});

test('roles will not overwrite a config it cannot read', (t) => {
  const root = trackedProject(t);
  put(root, '.phaseproof/config.json', '{ "checks": [ ');
  const r = cli(root, 'roles', 'set', 'builder', 'opus');
  assert.equal(r.code, 1);
  assert.match(r.err, /cannot be read/);
  assert.equal(readFileSync(ppPath(root, 'config.json'), 'utf8'), '{ "checks": [ ');
});

test('roles preset writes all seven', (t) => {
  const root = trackedProject(t);
  const r = cli(root, 'roles', 'preset', 'lean');
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(readJson(ppPath(root, 'config.json'), {}).roles, PRESETS.lean);
  assert.equal(r.out.split('\n').length, 8);
  assert.match(r.out, /^code-reviewer\s+sonnet\s+high\s+config$/m);
  cli(root, 'roles', 'preset', 'max');
  assert.match(cli(root, 'roles').out, /^code-reviewer\s+fable\s+high\s+config$/m);
});

test('a role change after approval closes code and says so', (t) => {
  const root = approvedProject(t);
  const r = cli(root, 'roles', 'set', 'code-reviewer', 'haiku');
  assert.match(r.out, /code is now closed until the owner approves phase 01 again/);
  assert.equal(configChanged(root, '01'), true);
  assert.match(cli(root, 'status').out, /stale, checks, doc paths or roles changed/);
  assert.match(cli(root, 'status').out, /roles\s+code-reviewer haiku\/high/);
  assert.equal(cli(root, 'gate', '01').code, 1);
  assert.equal(approve(root).code, 0);
  assert.equal(configChanged(root, '01'), false);
});

test('setting a role to what it already resolves to closes nothing new', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles', 'preset', 'default');
  assert.equal(configChanged(root, '01'), true, 'adding the section is a change');
  approve(root);
  assert.doesNotMatch(cli(root, 'roles', 'set', 'builder', 'sonnet').out, /closed/);
  assert.equal(configChanged(root, '01'), false);
});

test('without a roles section, a project with an approval is unchanged by reading roles', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles');
  assert.equal(configChanged(root, '01'), false);
  assert.doesNotMatch(cli(root, 'status').out, /roles/);
});

function approveText(t: TestContext, setup) {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', 'VERDICT: PASS\n');
  setup(root);
  return { root, r: approve(root) };
}

test('approve lists the roles it signed and warns about nothing for lean', (t) => {
  const { r } = approveText(t, (root: string) => cli(root, 'roles', 'preset', 'lean'));
  assert.equal(r.code, 0, r.err);
  assert.match(
    r.out,
    /Roles signed: doc-reviewer sonnet\/high, design-reviewer sonnet\/high, code-reviewer sonnet\/high; the others are at their defaults\./,
  );
  assert.doesNotMatch(r.out, /lower tier/);
});

test('approve says nothing about roles when the config has none', (t) => {
  const { r } = approveText(t, () => {});
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.out, /Roles|lower tier/);
});

test('approve warns, but does not refuse, a reviewer below the builder', (t) => {
  const { root, r } = approveText(t, (project: string) =>
    cli(project, 'roles', 'set', 'code-reviewer', 'haiku'),
  );
  assert.equal(r.code, 0);
  assert.match(
    r.out,
    /Warning: code-reviewer \(haiku\) is on a lower tier than the builder \(sonnet\)/,
  );
  assert.equal((r.out.match(/lower tier/g) ?? []).length, 1);
  assert.ok(existsSync(ppPath(root, 'approvals', 'phase-01.json')));
});

test('approve says when every role is at its default', (t) => {
  const { r } = approveText(t, (root: string) => cli(root, 'roles', 'preset', 'default'));
  assert.match(r.out, /Roles signed: all seven at their defaults\./);
});

test('approve refuses roles with a problem and names the key', (t) => {
  const { root, r } = approveText(t, (project: string) =>
    setRoles(project, { 'code-reviewer': { model: 'gpt' }, builder: { effort: 'huge' } }),
  );
  assert.equal(r.code, 1);
  assert.match(r.err, /roles\.builder\.effort "huge"/, 'the first problem, in role order');
  assert.equal(existsSync(ppPath(root, 'approvals', 'phase-01.json')), false);
});

const agentStart = (root: string, subagentType, extra = {}, toolName = 'Agent') =>
  JSON.stringify({
    cwd: root,
    hook_event_name: 'PreToolUse',
    tool_name: toolName,
    tool_use_id: 'toolu_1',
    tool_input: { description: 'review', prompt: 'look', subagent_type: subagentType, ...extra },
  });
const applied = (root: string) =>
  existsSync(join(root, '.phaseproof/runs/roles-applied.jsonl'))
    ? readFileSync(join(root, '.phaseproof/runs/roles-applied.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
    : [];

test('roleForAgent only knows phaseproof agents with a role name', () => {
  assert.equal(roleForAgent('phaseproof:code-reviewer'), 'code-reviewer');
  assert.equal(roleForAgent('code-reviewer'), null);
  assert.equal(roleForAgent('other:code-reviewer'), null);
  assert.equal(roleForAgent('phaseproof:janitor'), null);
  assert.equal(roleForAgent(undefined), null);
});

test('the matcher covers agent starts', () => {
  const matcher = JSON.parse(readFileSync(HOOKS_JSON, 'utf8')).hooks.PreToolUse[0].matcher.split(
    '|',
  );
  assert.ok(matcher.includes('Agent'));
  assert.ok(matcher.includes('Task'));
});

test('hook: no roles section, an agent start gets no answer and no record', (t) => {
  const root = trackedProject(t);
  assert.equal(respond(agentStart(root, 'phaseproof:code-reviewer'), ''), '');
  assert.equal(existsSync(ppPath(root, 'runs', 'roles-applied.jsonl')), false);
});

test('hook: the role sets model and effort on the call and keeps the rest', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'set', 'code-reviewer', 'haiku');
  const out = JSON.parse(
    respond(agentStart(root, 'phaseproof:code-reviewer', { run_in_background: false }), ''),
  );
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.deepEqual(out.hookSpecificOutput.updatedInput, {
    description: 'review',
    prompt: 'look',
    subagent_type: 'phaseproof:code-reviewer',
    run_in_background: false,
    model: 'haiku',
    effort: 'high',
  });
  assert.equal(
    out.hookSpecificOutput.permissionDecision,
    undefined,
    'never decides the permission',
  );
  const [line] = applied(root);
  assert.equal(applied(root).length, 1);
  assert.deepEqual(
    {
      role: line.role,
      agent: line.agent,
      model: line.model,
      effort: line.effort,
      phase: line.phase,
    },
    {
      role: 'code-reviewer',
      agent: 'phaseproof:code-reviewer',
      model: 'haiku',
      effort: 'high',
      phase: '01',
    },
  );
});

test('hook: a default role in a project with a roles section is applied too', (t) => {
  const root = trackedProject(t);
  setRoles(root, {});
  const out = JSON.parse(respond(agentStart(root, 'phaseproof:builder'), ''));
  assert.equal(out.hookSpecificOutput.updatedInput.model, 'sonnet');
  assert.equal(out.hookSpecificOutput.updatedInput.effort, 'medium');
});

test('hook: the roles win over a model the caller asked for, and Task is handled like Agent', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'preset', 'lean');
  const out = JSON.parse(
    respond(
      agentStart(root, 'phaseproof:code-reviewer', { model: 'opus', effort: 'max' }, 'Task'),
      '',
    ),
  );
  assert.equal(out.hookSpecificOutput.updatedInput.model, 'sonnet');
  assert.equal(out.hookSpecificOutput.updatedInput.effort, 'high');
});

test('hook: other agents, unknown roles and calls without a type are left alone', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'preset', 'lean');
  for (const type of [
    'general-purpose',
    'code-reviewer',
    'someone-else:code-reviewer',
    'phaseproof:janitor',
    undefined,
  ]) {
    assert.equal(respond(agentStart(root, type), ''), '', String(type));
  }
  assert.deepEqual(applied(root), []);
});

test('hook: a project without a state file is left alone and nothing is written', (t) => {
  const root = tempProject(t);
  put(
    root,
    '.phaseproof/config.json',
    JSON.stringify({ roles: { 'code-reviewer': { model: 'haiku' } } }),
  );
  assert.equal(respond(agentStart(root, 'phaseproof:code-reviewer'), ''), '');
  assert.equal(existsSync(ppPath(root, 'runs')), false);
});

test('hook: roles with problems still answer, using defaults for the bad values', (t) => {
  const root = trackedProject(t);
  setRoles(root, { 'code-reviewer': { model: 'gpt', effort: 'max' } });
  const out = JSON.parse(respond(agentStart(root, 'phaseproof:code-reviewer'), ''));
  assert.equal(out.hookSpecificOutput.updatedInput.model, 'opus');
  assert.equal(out.hookSpecificOutput.updatedInput.effort, 'max');
});

test('hook: a record that cannot be written does not stop the answer', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'preset', 'lean');
  put(root, '.phaseproof/runs/roles-applied.jsonl/blocker', 'x');
  const out = JSON.parse(respond(agentStart(root, 'phaseproof:code-reviewer'), ''));
  assert.equal(out.hookSpecificOutput.updatedInput.model, 'sonnet');
});

test('hook: runs as a process and answers for an agent start', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'set', 'code-reviewer', 'haiku');
  const r = spawnSync(process.execPath, [HOOK], {
    input: agentStart(root, 'phaseproof:code-reviewer'),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: '' },
  });
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.updatedInput.model, 'haiku');
});

test('roleCall returns null and writes nothing for a plain agent', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'preset', 'lean');
  assert.equal(roleCall(root, { subagent_type: 'Explore' }), null);
  assert.equal(roleCall(root, undefined), null);
  assert.deepEqual(applied(root), []);
});

test('review history records the model and effort the hook applied', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'set', 'code-reviewer', 'haiku');
  respond(agentStart(root, 'phaseproof:code-reviewer'), '');
  put(root, '.phaseproof/reviews/phase-01-code.md', 'VERDICT: PASS\n');
  assert.equal(recordHistory(root, join(root, '.phaseproof/reviews/phase-01-code.md')), true);
  const [entry] = readHistory(root);
  assert.equal(entry?.kind, 'code');
  assert.equal(entry?.['model'], 'haiku');
  assert.equal(entry?.['effort'], 'high');
  assert.equal(readJson(ppPath(root, 'config.json'), {}).roles['code-reviewer'].model, 'haiku');
});

test('review history matches the reviewer to the kind of review', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'preset', 'lean');
  respond(agentStart(root, 'phaseproof:doc-reviewer'), '');
  put(root, '.phaseproof/reviews/phase-01-docs.md', 'VERDICT: PASS\n');
  put(root, '.phaseproof/reviews/phase-01-code.md', 'VERDICT: FAIL\n');
  recordHistory(root, join(root, '.phaseproof/reviews/phase-01-docs.md'));
  recordHistory(root, join(root, '.phaseproof/reviews/phase-01-code.md'));
  const [docs, code] = readHistory(root);
  assert.equal(docs?.['model'], 'sonnet');
  assert.equal(code['model'], undefined, 'no code reviewer start was recorded');
});

test('review history in a project without roles has no model', (t) => {
  const root = trackedProject(t);
  put(root, '.phaseproof/reviews/phase-01-code.md', 'VERDICT: PASS\n');
  recordHistory(root, join(root, '.phaseproof/reviews/phase-01-code.md'));
  const [entry] = readHistory(root);
  assert.equal('model' in entry, false);
  assert.equal('effort' in entry, false);
});

test('appliedFor skips damaged lines and takes the latest start', (t) => {
  const root = trackedProject(t);
  const line = (model) => JSON.stringify({ role: 'builder', phase: '01', model, effort: 'low' });
  put(
    root,
    '.phaseproof/runs/roles-applied.jsonl',
    `${line('haiku')}\nnot json\n${line('opus')}\n${line('gpt')}\n`,
  );
  assert.deepEqual(appliedFor(root, 'builder', '01'), { model: 'opus', effort: 'low' });
  assert.equal(appliedFor(root, 'builder', '02'), null);
  assert.equal(appliedFor(root, 'explorer', '01'), null);
});

test('the hook answers an unrelated project quickly', (t) => {
  const root = tempProject(t);
  const started = process.hrtime.bigint();
  const r = spawnSync(process.execPath, [HOOK], {
    input: agentStart(root, 'phaseproof:code-reviewer'),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  });
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(r.stdout, '');
  assert.ok(ms < 1500, `${ms} ms`);
});

const warnings = (root: string, env = {}) =>
  doctor(root, { env })
    .filter((f) => f.level === 'warn')
    .map((f) => f.text);

test('doctor warns once about CLAUDE_CODE_SUBAGENT_EFFORT and names it', (t) => {
  const root = trackedProject(t);
  const found = warnings(root, { CLAUDE_CODE_SUBAGENT_EFFORT: 'low' }).filter((w) =>
    w.includes('CLAUDE_CODE_SUBAGENT_EFFORT'),
  );
  assert.equal(found.length, 1);
  assert.equal(warnings(root, {}).filter((w) => w.includes('CLAUDE_CODE_SUBAGENT')).length, 0);
});

test('doctor warns about CLAUDE_CODE_SUBAGENT_MODEL, and once when it is forced', (t) => {
  const root = trackedProject(t);
  assert.equal(
    warnings(root, { CLAUDE_CODE_SUBAGENT_MODEL: 'haiku' }).filter((w) =>
      w.includes('CLAUDE_CODE_SUBAGENT_MODEL '),
    ).length,
    1,
  );
  const forced = warnings(root, {
    CLAUDE_CODE_SUBAGENT_MODEL: 'haiku',
    CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1',
  }).filter((w) => w.includes('CLAUDE_CODE_SUBAGENT_MODEL'));
  assert.equal(forced.length, 1);
});

test('doctor reports roles problems and a reviewer below the builder', (t) => {
  const root = trackedProject(t);
  setRoles(root, { 'code-reviewer': { model: 'gpt' }, 'doc-reviewer': { model: 'haiku' } });
  const found = warnings(root);
  assert.ok(found.some((w) => w.startsWith('roles.code-reviewer.model ')));
  assert.ok(
    found.some((w) =>
      /doc-reviewer \(haiku\) is on a lower tier than the builder \(sonnet\)/.test(w),
    ),
  );
});

test('doctor explains the plan failure and the lean preset when roles are set', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'preset', 'max');
  const texts = doctor(root, { env: {} }).map((f) => f.text);
  assert.ok(
    texts.some((x) =>
      /roles in config\.json: builder opus\/high.*model not available.*roles preset lean/.test(x),
    ),
  );
});

test('doctor says nothing about roles when the config has none', (t) => {
  const root = trackedProject(t);
  assert.ok(doctor(root, { env: {} }).every((f) => !/roles/.test(f.text)));
});

test('init writes no roles section', (t) => {
  const root = trackedProject(t);
  assert.equal(Object.hasOwn(readJson(ppPath(root, 'config.json'), {}), 'roles'), false);
});

test('status shows a roles line only when they differ from the defaults', (t) => {
  const root = trackedProject(t);
  assert.doesNotMatch(cli(root, 'status').out, /roles/);
  cli(root, 'roles', 'preset', 'default');
  assert.doesNotMatch(cli(root, 'status').out, /roles/);
  cli(root, 'roles', 'set', 'builder', 'opus', '--effort', 'max');
  assert.match(cli(root, 'status').out, /roles\s+builder opus\/max/);
});

test('agent files, skills and kickoff carry no model names and point at roles', () => {
  const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');
  for (const name of ROLES) {
    const m = /^model: (\w+)\r?\neffort: (\w+)$/m.exec(read(`agents/${name}.md`));
    assert.ok(m, name);
    assert.deepEqual(
      [m[1], m[2]],
      [DEFAULTS[name].model, DEFAULTS[name].effort],
      `${name} frontmatter matches the default`,
    );
    assert.doesNotMatch(
      read(`agents/${name}.md`).split('---').slice(2).join(''),
      /\b(haiku|sonnet|opus|fable)\b|claude-[a-z]+-\d/i,
      `${name} body names no model`,
    );
  }
  for (const skill of ['build', 'phase', 'design', 'quick', 'ship']) {
    const text = read(`skills/${skill}/SKILL.md`);
    assert.match(text, /roles/);
    assert.match(text, /roles preset lean/);
    assert.doesNotMatch(text, /\b(haiku|sonnet|opus|fable)\b/i, `${skill} names no model`);
  }
  assert.match(read('skills/kickoff/SKILL.md'), /phaseproof roles/);
});

test('the release notes name every new command and the version agrees everywhere', () => {
  const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');
  const entries = read('CHANGELOG.md').split(/^## /m).slice(1);
  const entry = entries.find((e) => e.startsWith('0.10.0 '));
  assert.ok(entry, 'the 0.10.0 entry is in the changelog');
  for (const phrase of [
    'phaseproof roles`',
    'roles set',
    'roles preset',
    '`lean`',
    '`max`',
    '`default`',
    '~/.claude/agents/',
  ])
    assert.ok(entry.includes(phrase), phrase);
  const latest = entries[0].split(' ')[0];
  assert.equal(JSON.parse(read('package.json')).version, latest);
  assert.equal(JSON.parse(read('.claude-plugin/plugin.json')).version, latest);
  assert.match(read('PRIVACY.md'), /roles-applied\.jsonl/);
  assert.match(read('docs/guide/models-and-reviewers.md'), /roles-applied\.jsonl/);
});

const bash = (root: string, command: string) =>
  respond(
    JSON.stringify({ cwd: root, tool_name: 'Bash', tool_use_id: 'b1', tool_input: { command } }),
    root,
  );
const addLine = (root: string, entry) => {
  const file = ppPath(root, 'runs', 'roles-applied.jsonl');
  put(
    root,
    '.phaseproof/runs/roles-applied.jsonl',
    `${existsSync(file) ? readFileSync(file, 'utf8') : ''}${JSON.stringify(entry)}\n`,
  );
};

test('approve stores the resolved table only when the config has a roles section', (t) => {
  const withRoles = approvedProject(t);
  assert.equal(readJson(ppPath(withRoles, 'approvals', 'phase-01.json'), {}).roles, undefined);
  cli(withRoles, 'roles', 'set', 'code-reviewer', 'haiku');
  approve(withRoles);
  const table = readJson(ppPath(withRoles, 'approvals', 'phase-01.json'), {}).roles;
  assert.equal(table.length, 7);
  assert.deepEqual(
    table.find((r) => r.role === 'code-reviewer'),
    { role: 'code-reviewer', model: 'haiku', effort: 'high' },
  );
});

test('repro: roles edited after approval, reviewer started, config restored: the signed model runs', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles', 'preset', 'default');
  approve(root);
  const signed = readFileSync(ppPath(root, 'config.json'), 'utf8');
  setRoles(root, {
    ...readJson(ppPath(root, 'config.json'), {}).roles,
    'code-reviewer': { model: 'haiku', effort: 'low' },
  });
  assert.equal(configChanged(root, '01'), true);
  const out = JSON.parse(respond(agentStart(root, 'phaseproof:code-reviewer'), ''));
  assert.equal(out.hookSpecificOutput.updatedInput.model, 'opus');
  assert.equal(out.hookSpecificOutput.updatedInput.effort, 'high');
  assert.deepEqual(
    applied(root)
      .filter((l) => l.role === 'code-reviewer')
      .map((l) => [l.model, l.effort]),
    [['opus', 'high']],
  );
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  put(root, '.phaseproof/config.json', signed);
  assert.equal(configChanged(root, '01'), false);
  const gate = cli(root, 'gate', '01');
  assert.equal(gate.code, 0, gate.err);
});

test('repro: a project approved without roles gets nothing from roles added later', (t) => {
  const root = approvedProject(t);
  const signed = readFileSync(ppPath(root, 'config.json'), 'utf8');
  setRoles(root, { 'code-reviewer': { model: 'haiku' } });
  assert.equal(respond(agentStart(root, 'phaseproof:code-reviewer'), ''), '');
  assert.equal(existsSync(ppPath(root, 'runs', 'roles-applied.jsonl')), false);
  put(root, '.phaseproof/config.json', signed);
  assert.equal(configChanged(root, '01'), false);
});

test('repro: an approval from an older version, with a table-less approval, is left alone too', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles', 'preset', 'lean');
  assert.equal(
    respond(agentStart(root, 'phaseproof:code-reviewer'), ''),
    '',
    'the approval on file has no table',
  );
});

test('gate refuses a reviewer start that does not match the signed role, naming both', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles', 'preset', 'default');
  approve(root);
  addLine(root, {
    at: new Date(Date.now() + 1000).toISOString(),
    phase: '01',
    role: 'code-reviewer',
    agent: 'phaseproof:code-reviewer',
    model: 'haiku',
    effort: 'low',
  });
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /code-reviewer was started on haiku\/low but the approval signed opus\/high/);
});

test('gate ignores starts from before the approval and starts that match', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles', 'preset', 'default');
  addLine(root, {
    at: '2000-01-01T00:00:00.000Z',
    phase: '01',
    role: 'code-reviewer',
    model: 'haiku',
    effort: 'low',
  });
  approve(root);
  addLine(root, {
    at: new Date(Date.now() + 1000).toISOString(),
    phase: '01',
    role: 'code-reviewer',
    model: 'opus',
    effort: 'high',
  });
  assert.doesNotMatch(cli(root, 'gate', '01').err, /was started on/);
});

test('gate refuses roles with a problem, naming the key', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles', 'preset', 'default');
  approve(root);
  setRoles(root, {
    ...readJson(ppPath(root, 'config.json'), {}).roles,
    builder: { model: 'gpt', effort: 'medium' },
  });
  assert.equal(
    configChanged(root, '01'),
    false,
    'a bad value resolves to the default, so only the problem check can catch it',
  );
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /roles\.builder\.model/);
});

const docsRoot = (t: TestContext) => {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', 'VERDICT: PASS\n');
  cli(root, 'roles', 'preset', 'default');
  return root;
};
const startDoc = (root: string, extra = {}) =>
  respond(agentStart(root, 'phaseproof:doc-reviewer', extra), '');
const setDoc = (root: string, value) => {
  const c = readJson(ppPath(root, 'config.json'), {});
  c.roles['doc-reviewer'] = value;
  writeJson(ppPath(root, 'config.json'), c);
};

test('the doc reviewer reads the config, approved or not', (t) => {
  const root = docsRoot(t);
  setDoc(root, { model: 'sonnet', effort: 'high' });
  assert.equal(
    JSON.parse(startDoc(root, { model: 'haiku' })).hookSpecificOutput.updatedInput.model,
    'sonnet',
  );
  assert.equal(cli(root, 'approve', '01').code, 0);
  setDoc(root, { model: 'haiku', effort: 'low' });
  const out = JSON.parse(startDoc(root));
  assert.deepEqual(
    [out.hookSpecificOutput.updatedInput.model, out.hookSpecificOutput.updatedInput.effort],
    ['haiku', 'low'],
  );
  assert.deepEqual(
    applied(root).map((l) => [l.role, l.model]),
    [
      ['doc-reviewer', 'sonnet'],
      ['doc-reviewer', 'haiku'],
    ],
  );
});

test('the design reviewer reads the config too, and a project without roles gets nothing', (t) => {
  const root = docsRoot(t);
  assert.equal(
    JSON.parse(respond(agentStart(root, 'phaseproof:design-reviewer'), '')).hookSpecificOutput
      .updatedInput.model,
    'opus',
  );
  const plain = trackedProject(t);
  assert.equal(startDoc(plain), '');
  assert.equal(existsSync(ppPath(plain, 'runs', 'roles-applied.jsonl')), false);
});

test('D: the code reviewer stays on the signed table after a config change', (t) => {
  const root = docsRoot(t);
  assert.equal(cli(root, 'approve', '01').code, 0);
  cli(root, 'roles', 'set', 'code-reviewer', 'sonnet');
  assert.equal(
    JSON.parse(respond(agentStart(root, 'phaseproof:code-reviewer'), '')).hookSpecificOutput
      .updatedInput.model,
    'opus',
  );
  assert.equal(cli(root, 'approve', '01').code, 0);
  assert.equal(
    JSON.parse(respond(agentStart(root, 'phaseproof:code-reviewer'), '')).hookSpecificOutput
      .updatedInput.model,
    'sonnet',
  );
});

test('E: a project with no roles section is untouched', (t) => {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n');
  assert.equal(startDoc(root), '');
  put(root, '.phaseproof/reviews/phase-01-docs.md', 'VERDICT: PASS\n');
  recordHistory(root, join(root, '.phaseproof/reviews/phase-01-docs.md'));
  const r = cli(root, 'approve', '01');
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.out, /doc-reviewer start/);
  assert.equal('roles' in readJson(ppPath(root, 'approvals', 'phase-01.json'), {}), false);
  assert.equal(existsSync(ppPath(root, 'runs', 'roles-applied.jsonl')), false);
  assert.equal('model' in readHistory(root)[0], false);
});

test('approve says which model the last doc reviewer start used, and never refuses for it', (t) => {
  const root = docsRoot(t);
  startDoc(root);
  const same = cli(root, 'approve', '01');
  assert.equal(same.code, 0);
  assert.match(
    same.out,
    /The last recorded doc-reviewer start used opus\/high, the one being signed\./,
  );
  assert.doesNotMatch(same.out, /Warning: the last recorded/);

  setDoc(root, { model: 'sonnet', effort: 'high' });
  const differs = cli(root, 'approve', '01');
  assert.equal(differs.code, 0);
  assert.match(
    differs.out,
    /Warning: the last recorded doc-reviewer start used opus\/high, but doc-reviewer is being signed as sonnet\/high\./,
  );
});

test('approve says when no doc reviewer start was recorded, and prints nothing for --quick', (t) => {
  const root = docsRoot(t);
  const none = cli(root, 'approve', '01');
  assert.equal(none.code, 0);
  assert.match(none.out, /No doc-reviewer start was recorded for this phase/);
  assert.doesNotMatch(cli(root, 'approve', '01', '--quick').out, /doc-reviewer start/);
});

test('the history line carries the latest recorded start of its reviewer, by position', (t) => {
  const root = docsRoot(t);
  setDoc(root, { model: 'haiku', effort: 'low' });
  startDoc(root);
  setDoc(root, { model: 'sonnet', effort: 'medium' });
  startDoc(root);
  put(root, '.phaseproof/reviews/phase-01-docs.md', 'VERDICT: PASS\n\nlatest\n');
  recordHistory(root, join(root, '.phaseproof/reviews/phase-01-docs.md'));
  const [entry] = readHistory(root);
  assert.deepEqual([entry?.['model'], entry?.['effort']], ['sonnet', 'medium']);
});

test('the gate counts starts by their place in the record, not by time', (t) => {
  const root = docsRoot(t);
  const future = new Date(Date.now() + 86400000).toISOString();
  addLine(root, { at: future, phase: '01', role: 'code-reviewer', model: 'haiku', effort: 'low' });
  cli(root, 'approve', '01');
  assert.doesNotMatch(
    cli(root, 'gate', '01').err,
    /was started on/,
    'a line from before the approval is ignored whatever its time says',
  );
  addLine(root, {
    at: '2000-01-01T00:00:00.000Z',
    phase: '01',
    role: 'code-reviewer',
    model: 'haiku',
    effort: 'low',
  });
  assert.match(
    cli(root, 'gate', '01').err,
    /code-reviewer was started on haiku\/low but the approval signed opus\/high/,
  );
});

test('the shell guard refuses any command that names the applied record', (t) => {
  const root = trackedProject(t);
  for (const cmd of [
    'cd .phaseproof && echo x >> runs/roles-applied.jsonl',
    'echo x >> "$(printf .phaseproof)/runs/roles-applied.jsonl"',
    'cat roles-applied.jsonl',
    'rm .phaseproof/runs/ROLES-APPLIED.JSONL',
  ])
    assert.match(bash(root, cmd), /"permissionDecision":"deny"/, cmd);
  assert.equal(bash(root, 'ls'), '');
});

test('known gap: a command that builds the file name from pieces is not caught', (t) => {
  const root = trackedProject(t);
  assert.equal(bash(root, 'echo x >> "$(printf roles-)applied.jsonl"'), '');
});

function signedProject(t: TestContext) {
  const root = approvedProject(t);
  cli(root, 'roles', 'preset', 'default');
  assert.equal(approve(root).code, 0);
  return root;
}
const withCodeReviewer = (root: string, value) =>
  setRoles(root, { ...readJson(ppPath(root, 'config.json'), {}).roles, 'code-reviewer': value });
const bad = { model: 'haiku', effort: 'low' };

test('state.json rewritten to phase "1" still finds the approval, and the gate passes on the signed model', (t) => {
  const root = signedProject(t);
  const config = readFileSync(ppPath(root, 'config.json'), 'utf8');
  const state = readFileSync(ppPath(root, 'state.json'), 'utf8');
  put(root, '.phaseproof/state.json', '{"version":1,"phase":"1"}');
  withCodeReviewer(root, bad);
  const out = JSON.parse(respond(agentStart(root, 'phaseproof:code-reviewer'), ''));
  assert.deepEqual(
    [out.hookSpecificOutput.updatedInput.model, out.hookSpecificOutput.updatedInput.effort],
    ['opus', 'high'],
  );
  assert.equal(applied(root).pop().phase, '01', 'the record line is written with the padded phase');
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  put(root, '.phaseproof/config.json', config);
  put(root, '.phaseproof/state.json', state);
  assert.equal(cli(root, 'gate', '01').code, 0);
});

test('state.json rewritten to {} makes the hook leave working roles alone and record the start with no phase', (t) => {
  const root = signedProject(t);
  const before = applied(root).length;
  put(root, '.phaseproof/state.json', '{}');
  withCodeReviewer(root, bad);
  assert.equal(respond(agentStart(root, 'phaseproof:code-reviewer'), ''), '');
  assert.equal(applied(root).length, before + 1);
  assert.equal(applied(root).pop().phase, null);
  assert.equal(
    JSON.parse(respond(agentStart(root, 'phaseproof:doc-reviewer'), '')).hookSpecificOutput
      .updatedInput.model,
    'opus',
    'doc reviewer still reads the config',
  );
});

test('an unreadable phase: the call asks for haiku itself, state.json is restored, and the gate refuses', (t) => {
  const root = signedProject(t);
  const state = readFileSync(ppPath(root, 'state.json'), 'utf8');
  put(root, '.phaseproof/state.json', '');
  assert.equal(respond(agentStart(root, 'phaseproof:code-reviewer', { model: 'haiku' }), ''), '');
  const line = applied(root).pop();
  assert.deepEqual(
    [line.phase, line.role, line.model, line.effort],
    [null, 'code-reviewer', 'haiku', null],
  );
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  put(root, '.phaseproof/state.json', state);
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /code-reviewer was started for phase none \(haiku\/none\)/);
});

test('an unreadable phase in a project with no roles and no record writes nothing', (t) => {
  const root = trackedProject(t);
  put(root, '.phaseproof/state.json', '{}');
  assert.equal(respond(agentStart(root, 'phaseproof:code-reviewer', { model: 'haiku' }), ''), '');
  assert.equal(existsSync(ppPath(root, 'runs', 'roles-applied.jsonl')), false);
});

test('the gate refuses a start recorded under another phase, or none', (t) => {
  for (const phase of ['1', undefined, '02']) {
    const root = signedProject(t);
    addLine(root, {
      at: new Date().toISOString(),
      phase,
      role: 'code-reviewer',
      model: 'haiku',
      effort: 'low',
    });
    const r = cli(root, 'gate', '01');
    assert.equal(r.code, 1, String(phase));
    assert.match(
      r.err,
      new RegExp(
        `code-reviewer was started for phase ${phase ?? 'none'} \\(haiku/low\\) but the approval signed opus/high for phase 01`,
      ),
    );
  }
});

test('every working role counts, not only the reviewers', (t) => {
  const root = signedProject(t);
  addLine(root, {
    at: new Date().toISOString(),
    phase: '01',
    role: 'builder',
    model: 'opus',
    effort: 'max',
  });
  assert.match(
    cli(root, 'gate', '01').err,
    /builder was started on opus\/max but the approval signed sonnet\/medium/,
  );
});

test('a record deleted, then one bad line, is refused', (t) => {
  const root = signedProject(t);
  unlinkSync(ppPath(root, 'runs', 'roles-applied.jsonl'));
  addLine(root, {
    at: new Date().toISOString(),
    phase: '01',
    role: 'code-reviewer',
    model: 'haiku',
    effort: 'low',
  });
  const r = cli(root, 'gate', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /was rewound or replaced/);
});

test('a record truncated, then three bad lines, is refused', (t) => {
  const root = signedProject(t);
  const file = ppPath(root, 'runs', 'roles-applied.jsonl');
  assert.ok(readFileSync(file, 'utf8').split('\n').filter(Boolean).length >= 1);
  put(root, '.phaseproof/runs/roles-applied.jsonl', '');
  for (const i of range(3))
    addLine(root, {
      at: new Date().toISOString(),
      phase: '01',
      role: 'code-reviewer',
      model: 'haiku',
      effort: 'low',
    });
  const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean).length;
  assert.equal(lines, 3);
  assert.match(cli(root, 'gate', '01').err, /was rewound or replaced/);
});

test('an approval with no stored count is not checked against the record', (t) => {
  const root = signedProject(t);
  const file = ppPath(root, 'approvals', 'phase-01.json');
  const { appliedCount, ...rest } = readJson(file, {});
  writeJson(file, rest);
  addLine(root, {
    at: new Date().toISOString(),
    phase: '1',
    role: 'code-reviewer',
    model: 'haiku',
    effort: 'low',
  });
  assert.doesNotMatch(cli(root, 'gate', '01').err, /was started|rewound/);
});

test('the shell guard refuses a command that names state.json, reads included', (t) => {
  const root = trackedProject(t);
  for (const cmd of [
    `printf '{"version":1,"phase":"1"}' > .phaseproof/state.json`,
    'cat .phaseproof/state.json',
    'echo {} > .PhaseProof/state.json',
  ]) {
    assert.match(bash(root, cmd), /"permissionDecision":"deny"/, cmd);
  }
  assert.equal(
    bash(root, 'cd .phaseproof && printf x > state.json'),
    '',
    'known gap: a command that reaches the file without naming its path',
  );
});

test('honest path: gate 01, next, then phase 02 approved with a role change, its reviewer started, gate 02 passes', (t) => {
  const root = signedProject(t);
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  assert.equal(cli(root, 'gate', '01').code, 0);
  assert.equal(cli(root, 'next').code, 0);
  put(root, 'phases/phase-02-more/scope.md', '# Phase 02\n');
  put(root, '.phaseproof/reviews/phase-02-docs.md', PASS);
  cli(root, 'roles', 'set', 'code-reviewer', 'sonnet');
  assert.equal(cli(root, 'approve', '02').code, 0);
  const out = JSON.parse(respond(agentStart(root, 'phaseproof:code-reviewer'), ''));
  assert.equal(out.hookSpecificOutput.updatedInput.model, 'sonnet');
  assert.equal(applied(root).pop().phase, '02');
  put(root, '.phaseproof/reviews/phase-02-code.md', PASS);
  const gate = cli(root, 'gate', '02');
  assert.equal(gate.code, 0, gate.err);
});

test('init and approve write the no-text-conversion rule for the record, next to the union line', (t) => {
  const root = trackedProject(t);
  const file = ppPath(root, '.gitattributes');
  assert.match(readFileSync(file, 'utf8'), /^runs\/roles-applied\.jsonl -text$/m);
  assert.match(readFileSync(file, 'utf8'), /^runs\/reviews\.jsonl merge=union$/m);
  const old = approvedProject(t);
  unlinkSync(ppPath(old, '.gitattributes'));
  cli(old, 'approve', '01');
  assert.match(readFileSync(ppPath(old, '.gitattributes'), 'utf8'), /roles-applied\.jsonl -text/);
});

test('the shell refusal does not claim a write when the command only reads', (t) => {
  const root = trackedProject(t);
  const out = JSON.parse(bash(root, 'cat .phaseproof/state.json'));
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /even one that only reads/);
  assert.doesNotMatch(out.hookSpecificOutput.permissionDecisionReason, /written/);
});
