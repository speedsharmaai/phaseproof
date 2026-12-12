import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { configChanged, configHash, ppPath, readJson, writeJson } from '../scripts/lib/project.mjs';
import {
  DEFAULTS,
  EFFORTS,
  MODELS,
  PRESETS,
  ROLES,
  appliedFor,
  differsFromDefaults,
  formatRoles,
  loadRoles,
  resolveRoles,
  roleCall,
  roleForAgent,
  weakReviewerNote,
} from '../scripts/lib/roles.mjs';
import { approvedProject, cli, put, tempProject } from './helpers.mjs';

const setRoles = (root, roles) => writeJson(ppPath(root, 'config.json'), { ...readJson(ppPath(root, 'config.json'), {}), roles });

function trackedProject(t) {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  return root;
}

test('the seven roles, four models and five efforts', () => {
  assert.deepEqual(ROLES, ['researcher', 'explorer', 'builder', 'doc-reviewer', 'design-reviewer', 'code-reviewer', 'ship-verifier']);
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
  assert.ok(roles.table.every((r) => r.source === 'default' && r.model === DEFAULTS[r.role].model && r.effort === DEFAULTS[r.role].effort));
});

test('one overridden role changes only that row', (t) => {
  const root = trackedProject(t);
  setRoles(root, { 'code-reviewer': { model: 'haiku' } });
  const { present, table, problems } = loadRoles(root);
  assert.equal(present, true);
  assert.deepEqual(problems, []);
  const changed = table.filter((r) => r.source === 'config');
  assert.deepEqual(changed.map((r) => r.role), ['code-reviewer']);
  assert.equal(changed[0].model, 'haiku');
  assert.equal(changed[0].effort, DEFAULTS['code-reviewer'].effort);
  assert.deepEqual(differsFromDefaults(table).map((r) => r.role), ['code-reviewer']);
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
  assert.deepEqual(keys({ 'code-reviewer': { model: 'claude-opus-5-5' } }), ['roles.code-reviewer.model']);
  assert.deepEqual(keys({ builder: { effort: 'extreme' } }), ['roles.builder.effort']);
  assert.deepEqual(keys({ janitor: { model: 'haiku' } }), ['roles.janitor']);
  assert.deepEqual(keys({ builder: 'opus' }), ['roles.builder']);
  assert.deepEqual(keys({ builder: { modle: 'opus' } }), ['roles.builder.modle']);
  assert.deepEqual(keys('opus'), ['roles']);
  assert.deepEqual(keys(['opus']), ['roles']);
  assert.match(resolveRoles({ builder: { model: 'claude-opus-5-5' } }).problems[0].message, /aliases only/);
});

test('a bad value falls back to the default in the table', () => {
  const row = resolveRoles({ builder: { model: 'gpt', effort: 'max' } }).table.find((r) => r.role === 'builder');
  assert.equal(row.model, DEFAULTS.builder.model);
  assert.equal(row.effort, 'max');
});

test('presets: lean stays on sonnet or below, max builds on opus and reviews on fable', () => {
  assert.deepEqual(Object.keys(PRESETS), ['default', 'lean', 'max']);
  for (const preset of Object.values(PRESETS)) {
    assert.deepEqual(Object.keys(preset), ROLES);
    assert.deepEqual(resolveRoles(preset).problems, []);
  }
  assert.ok(Object.values(PRESETS.lean).every((r) => MODELS.indexOf(r.model) <= MODELS.indexOf('sonnet')));
  assert.equal(PRESETS.max.builder.model, 'opus');
  for (const name of ['doc-reviewer', 'design-reviewer', 'code-reviewer']) assert.equal(PRESETS.max[name].model, 'fable');
  assert.deepEqual(PRESETS.default, DEFAULTS);
});

test('an approval made before this phase still counts as unchanged', (t) => {
  const root = approvedProject(t);
  const approval = readJson(ppPath(root, 'approvals', 'phase-01.json'), {});
  assert.equal(approval.configHash, configHash(root));
  assert.equal(configChanged(root, '01'), false);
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
  const lines = formatRoles(resolveRoles({ 'code-reviewer': { model: 'fable', effort: 'high' } }).table).split('\n');
  assert.equal(lines.length, 8);
  assert.match(lines[0], /^role\s+model\s+effort\s+source$/);
  assert.match(lines.find((l) => l.startsWith('code-reviewer')), /^code-reviewer\s+fable\s+high\s+config$/);
  assert.equal(new Set(lines.map((l) => l.indexOf('  ') > 0)).size, 1);
});

test('weakReviewerNote names reviewers below the builder', () => {
  assert.equal(weakReviewerNote(resolveRoles({}).table), null);
  assert.equal(weakReviewerNote(resolveRoles(PRESETS.lean).table), null);
  const note = weakReviewerNote(resolveRoles({ builder: { model: 'opus' }, 'code-reviewer': { model: 'sonnet' } }).table);
  assert.match(note, /code-reviewer \(sonnet\) is on a lower tier than the builder \(opus\)/);
  assert.match(weakReviewerNote(resolveRoles({ 'doc-reviewer': { model: 'haiku' } }).table), /doc-reviewer \(haiku\)/);
});

test('roles prints all seven with their source', (t) => {
  const root = trackedProject(t);
  const r = cli(root, 'roles');
  assert.equal(r.code, 0);
  const lines = r.out.split('\n');
  assert.equal(lines.length, 8);
  for (const name of ROLES) assert.match(r.out, new RegExp(`^${name}\\s+${DEFAULTS[name].model}\\s+${DEFAULTS[name].effort}\\s+default$`, 'm'));
  assert.equal(existsSync(ppPath(root, 'config.json')) && readJson(ppPath(root, 'config.json'), {}).roles, undefined, 'printing writes nothing');
});

test('roles set writes the one key and prints the row', (t) => {
  const root = trackedProject(t);
  const r = cli(root, 'roles', 'set', 'code-reviewer', 'fable', '--effort', 'high');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^code-reviewer\s+fable\s+high\s+config$/m);
  assert.deepEqual(readJson(ppPath(root, 'config.json'), {}).roles, { 'code-reviewer': { model: 'fable', effort: 'high' } });
  assert.match(cli(root, 'roles').out, /^code-reviewer\s+fable\s+high\s+config$/m);
  assert.deepEqual(readJson(ppPath(root, 'config.json'), {}).checks, ['node -e "process.exit(0)"'], 'checks are kept');
});

test('roles set keeps an earlier effort and accepts the flag before the role', (t) => {
  const root = trackedProject(t);
  cli(root, 'roles', 'set', 'builder', 'sonnet', '--effort', 'xhigh');
  assert.match(cli(root, 'roles', 'set', 'builder', 'opus').out, /^builder\s+opus\s+xhigh\s+config$/m);
  assert.match(cli(root, 'roles', 'set', '--effort', 'low', 'explorer', 'haiku').out, /^explorer\s+haiku\s+low\s+config$/m);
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
  assert.equal(cli(root, 'approve', '01').code, 0);
  assert.equal(configChanged(root, '01'), false);
});

test('setting a role to what it already resolves to closes nothing new', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles', 'preset', 'default');
  assert.equal(configChanged(root, '01'), true, 'adding the section is a change');
  cli(root, 'approve', '01');
  assert.doesNotMatch(cli(root, 'roles', 'set', 'builder', 'sonnet').out, /closed/);
  assert.equal(configChanged(root, '01'), false);
});

test('without a roles section, a project with an approval is unchanged by reading roles', (t) => {
  const root = approvedProject(t);
  cli(root, 'roles');
  assert.equal(configChanged(root, '01'), false);
  assert.doesNotMatch(cli(root, 'status').out, /roles/);
});

function approveText(t, setup) {
  const root = tempProject(t);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', 'VERDICT: PASS\n');
  setup(root);
  return { root, r: cli(root, 'approve', '01') };
}

test('approve lists the roles it signed and warns about nothing for lean', (t) => {
  const { r } = approveText(t, (root) => cli(root, 'roles', 'preset', 'lean'));
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Roles signed: doc-reviewer sonnet\/high, design-reviewer sonnet\/high, code-reviewer sonnet\/high; the others are at their defaults\./);
  assert.doesNotMatch(r.out, /lower tier/);
});

test('approve says nothing about roles when the config has none', (t) => {
  const { r } = approveText(t, () => {});
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.out, /Roles|lower tier/);
});

test('approve warns, but does not refuse, a reviewer below the builder', (t) => {
  const { root, r } = approveText(t, (project) => cli(project, 'roles', 'set', 'code-reviewer', 'haiku'));
  assert.equal(r.code, 0);
  assert.match(r.out, /Warning: code-reviewer \(haiku\) is on a lower tier than the builder \(sonnet\)/);
  assert.equal((r.out.match(/lower tier/g) ?? []).length, 1);
  assert.ok(existsSync(ppPath(root, 'approvals', 'phase-01.json')));
});

test('approve says when every role is at its default', (t) => {
  const { r } = approveText(t, (root) => cli(root, 'roles', 'preset', 'default'));
  assert.match(r.out, /Roles signed: all seven at their defaults\./);
});

test('approve refuses roles with a problem and names the key', (t) => {
  const { root, r } = approveText(t, (project) => setRoles(project, { 'code-reviewer': { model: 'gpt' }, builder: { effort: 'huge' } }));
  assert.equal(r.code, 1);
  assert.match(r.err, /roles\.builder\.effort "huge"/, 'the first problem, in role order');
  assert.equal(existsSync(ppPath(root, 'approvals', 'phase-01.json')), false);
});
