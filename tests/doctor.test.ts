import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { doctor } from '../src/install/io';
import { cli, git, gitProject, put, tempProject, parsed } from './helpers';
import { setField, isRecord } from '../src/kernel';
import { without } from './guards';

const said = (root: string, options = {}) =>
  doctor(root, { node: '22.1.0', env: {}, ...options })
    .map((f) => `${f.level} ${f.text}`)
    .join('\n');

test('the plugin folder comes from CLAUDE_PLUGIN_ROOT when Claude Code sets it', (t) => {
  const root = gitProject(t);
  const elsewhere = tempProject(t);
  const saved = process.env['CLAUDE_PLUGIN_ROOT'];
  t.after(() => {
    if (saved === undefined) Reflect.deleteProperty(process.env, 'CLAUDE_PLUGIN_ROOT');
    else setField(process.env, 'CLAUDE_PLUGIN_ROOT', saved);
  });
  setField(process.env, 'CLAUDE_PLUGIN_ROOT', elsewhere);
  assert.ok(said(root).includes(`FAIL no hooks/hooks.json under ${elsewhere}`));
  put(elsewhere, 'hooks/hooks.json', '{}');
  assert.match(said(root), /ok plugin hooks file found/);
});

test('a forced model set to 0 or false in any letter case is not forced', (t) => {
  const root = gitProject(t);
  const forced = (value: string) =>
    /MODEL_FORCE is set/.test(said(root, { env: { CLAUDE_CODE_SUBAGENT_MODEL_FORCE: value } }));
  assert.deepEqual(['1', 'true', '0', 'false', 'FALSE', ''].filter(forced), ['1', 'true']);
});

test('an approval from before `base` was recorded is judged by its head', (t) => {
  const root = gitProject(t);
  assert.equal(cli(root, 'approve', '01').code, 0);
  const file = '.phaseproof/approvals/phase-01.json';
  const approval = parsed(readFileSync(join(root, file), 'utf8'), isRecord);
  put(root, file, JSON.stringify({ ...without(approval, 'base'), head: approval['base'] }));
  assert.doesNotMatch(said(root), /is gone/);
  put(root, file, JSON.stringify({ ...without(approval, 'base'), head: 'c'.repeat(40) }));
  assert.match(said(root), /approval's base commit cccccccccccc is gone/);
});

test('a project without config.json is not told that the file is broken', (t) => {
  const root = gitProject(t);
  rmSync(join(root, '.phaseproof/config.json'));
  assert.doesNotMatch(said(root), /cannot be read as JSON/);
});

test('a repository with no commit yet is named', (t) => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  assert.match(said(root), /warn the repository has no commits yet/);
  assert.match(said(gitProject(t)), /ok git repository with history/);
});

test('roles are called fine only when nothing is wrong with them', (t) => {
  const right = gitProject(t, { roles: { builder: { model: 'sonnet' } } });
  assert.match(said(right), /^ok roles in config\.json/m);
  const wrong = gitProject(t, {
    roles: { builder: { model: 'sonnet' }, nobody: { model: 'opus' } },
  });
  assert.match(said(wrong), /approve refuses it until it is fixed/);
  assert.doesNotMatch(said(wrong), /^ok roles in config\.json/m);
});

test('untracked files are reported from the 501st on', (t) => {
  const root = gitProject(t);
  for (const i of Array(500).keys()) put(root, `build/${i}.txt`);
  assert.doesNotMatch(said(root), /untracked files/);
  put(root, 'build/500.txt');
  assert.match(said(root), /warn 501 untracked files are not gitignored/);
});
