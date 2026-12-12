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
