import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { approvedProject, parsed, put, tempProject } from './helpers';
import {
  addedKeys,
  hasGroup,
  hooksAt,
  isSameAsBefore,
  mergeHooks,
  pathTo,
  removeGroups,
} from '../src/install/merge';
import { codexGroups, installGroups } from '../src/install/host-config';
import { installHost, uninstallHost } from '../src/install/io';
import { missingDirs, problemWith } from '../src/install/io/paths';
import { isRecord, textValue } from '../src/kernel';
import { dig } from './guards';

const spec = { at: ['hooks'], base: { version: 1 } };
const groups = { preToolUse: { type: 'command' } };
const merged = (before: string | null) => mergeHooks(before, { groups, file: 'f.json', spec });

test('the hook entry goes after what is there, and the file keeps its other keys', () => {
  const before = '{"keep":1,"hooks":{"preToolUse":[{"a":1}],"other":[]}}';
  assert.deepEqual(parsed(merged(before), isRecord), {
    version: 1,
    keep: 1,
    hooks: { preToolUse: [{ a: 1 }, { type: 'command' }], other: [] },
  });
  assert.equal(
    merged(null),
    `${JSON.stringify({ version: 1, hooks: { preToolUse: [groups.preToolUse] } }, null, 2)}\n`,
  );
});

test('a settings file that cannot take the entry is refused with nothing written', () => {
  assert.throws(() => merged('x'), /f\.json is not valid JSON, so nothing was written/);
  for (const text of ['[]', '5', 'null', '{"hooks":[]}', '{"hooks":null}']) {
    assert.throws(() => merged(text), /does not have the shape \{"hooks": \{\.\.\.\}\}/, text);
  }
  assert.throws(
    () => mergeHooks('[]', { groups, file: 'f', spec: { at: ['mine'] } }),
    /an object at mine/,
  );
  assert.throws(() => merged('{"hooks":{"preToolUse":null}}'), /"preToolUse" is not a list/);
});

test('only the keys install added are named, and an unreadable old file counts as empty', () => {
  assert.deepEqual(addedKeys(null, spec), ['version']);
  assert.deepEqual(addedKeys('{"version":2}', spec), []);
  assert.deepEqual(addedKeys('x', spec), ['version']);
  assert.deepEqual(addedKeys('{}', { at: ['hooks'] }), []);
});

test('removing the entry keeps the others and drops what is left empty', () => {
  const config = { keep: 1, hooks: { preToolUse: [{ a: 1 }, groups.preToolUse] } };
  const at = ['hooks'];
  assert.deepEqual(removeGroups(config, { groups, at }), {
    keep: 1,
    hooks: { preToolUse: [{ a: 1 }] },
  });
  assert.deepEqual(
    removeGroups({ keep: 1, hooks: { preToolUse: [groups.preToolUse] } }, { groups, at }),
    { keep: 1 },
  );
  assert.deepEqual(removeGroups({ preToolUse: [groups.preToolUse] }, { groups, at: [] }), {});
  for (const none of [null, undefined, 'x']) {
    assert.deepEqual(removeGroups(config, { groups: none, at }), config);
  }
  assert.equal(config.hooks.preToolUse.length, 2, 'the config handed in is not changed');
});

test('a stored path to the hooks that is not a list fails as it did', () => {
  assert.deepEqual(pathTo(['a', 1]), ['a', '1']);
  for (const at of ['hooks', 5, {}])
    assert.throws(() => pathTo(at), /at\.reduce is not a function/);
  assert.throws(() => pathTo(null), /Cannot read properties of null \(reading 'reduce'\)/);
  assert.equal(hooksAt({ a: { b: 2 } }, ['a', 'b']), 2);
  assert.equal(hooksAt(5, ['a']), undefined);
});

test('a group is found whatever the order of its keys', () => {
  assert.equal(hasGroup([{ b: 2, a: 1 }], { a: 1, b: 2 }), true);
  assert.equal(hasGroup({ a: 1 }, { a: 1 }), false);
});

test('a config counts as before when only the emptied hooks object differs', () => {
  assert.equal(isSameAsBefore('{"hooks":{},"a":1}', { a: 1 }, ['hooks']), true);
  assert.equal(isSameAsBefore('{"a":1}', { a: 1, hooks: {} }, ['hooks']), true);
  assert.equal(isSameAsBefore('{"a":2}', { a: 1 }, ['hooks']), false);
  assert.equal(isSameAsBefore('x', {}, ['hooks']), false);
  assert.equal(isSameAsBefore(5, {}, ['hooks']), false);
});

test('each tool gets its own shape of hook entry, pointing at the plugin', () => {
  const root = join('plugin', 'dir');
  assert.match(
    textValue(dig(installGroups('gemini', root)['BeforeTool'], 'hooks', '0', 'command')),
    /hook\.mjs" --host gemini$/,
  );
  assert.equal(dig(installGroups('copilot', root)['preToolUse'], 'timeoutSec'), 30);
  assert.equal(
    dig(installGroups('antigravity', root)['PreToolUse'], 'matcher'),
    '^(write_file|edit_file|run_command)$',
  );
  const after = dig(codexGroups(root)['PostToolUse'], 'hooks', '0', 'command');
  assert.match(textValue(after), /post\.mjs" --host codex$/);
});

test('a path install may not write is named', (t) => {
  const root = tempProject(t);
  assert.equal(problemWith(root, 'a/b/c.json'), null);
  put(root, 'file', 'x');
  assert.equal(problemWith(root, 'file/c.json'), 'file is a file where a folder should be');
  mkdirSync(join(root, 'dir'));
  assert.equal(problemWith(root, 'dir'), 'is a folder where a file should be');
  assert.deepEqual(missingDirs(root, 'dir/new/more/c.json'), ['dir/new', 'dir/new/more']);
});

test('a link is never written through', { skip: process.platform === 'win32' }, (t) => {
  const root = tempProject(t);
  mkdirSync(join(root, 'real'));
  symlinkSync(join(root, 'real'), join(root, '.codex'));
  assert.equal(problemWith(root, '.codex/hooks.json'), '.codex is a link');
});

test('install reports through the function it is given, and uninstall puts the file back', (t) => {
  const root = approvedProject(t);
  const before = '{"hooks":{"BeforeTool":[{"a":1}]}}';
  put(root, '.gemini/settings.json', before);
  const said: string[] = [];
  installHost(root, 'gemini', (text) => said.push(text));
  assert.equal(said.length, 2);
  assert.match(textValue(said[0]), /^phaseproof will write 1 file in this project:/);
  assert.equal(said[1], 'gemini installed.');
  uninstallHost(root, 'gemini', (text) => said.push(text));
  assert.equal(said[2], 'gemini uninstalled.');
  assert.equal(readFileSync(join(root, '.gemini/settings.json'), 'utf8'), before);
  assert.equal(existsSync(join(root, '.phaseproof/approvals/hosts.json')), false);
});

// The keys come from the stored record, so their number must not decide how deep the calls go.
test('an entry under a very long path is taken out without running out of stack', () => {
  const at = Array.from({ length: 50_000 }, () => 'k');
  const inner = { event: [{ ours: 1 }, { theirs: 1 }] };
  const config = at.reduceRight<Record<string, unknown>>((value, key) => ({ [key]: value }), inner);
  const out = removeGroups(config, { groups: { event: { ours: 1 } }, at });
  const found = dig(out, ...at);
  assert.deepEqual(found, { event: [{ theirs: 1 }] });
});
