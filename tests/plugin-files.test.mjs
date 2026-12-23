import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import { put, tempProject } from './helpers.mjs';
import { findPluginRoot, PLUGIN_ROOT, pluginFile } from './internals/phase/io/plugin-files.mjs';

test('the plugin folder is the nearest one above the file that holds .claude-plugin/', (t) => {
  const root = tempProject(t);
  put(root, '.claude-plugin/plugin.json', '{}');
  for (const rel of ['scripts/hook.mjs', 'scripts/lib/run-check.mjs', '.build/tests/e2e/a.mjs']) {
    assert.equal(findPluginRoot(join(root, rel)), `${root}${sep}`, rel);
  }
});

test('without the mark it does not throw, and takes the folder above the file\'s own', (t) => {
  const root = tempProject(t);
  assert.equal(findPluginRoot(join(root, 'scripts', 'hook.mjs')), `${root}${sep}`);
});

test('the running code finds its own plugin folder and the files in it', () => {
  assert.ok(PLUGIN_ROOT.endsWith(sep));
  assert.ok(existsSync(pluginFile('.claude-plugin', 'plugin.json')));
  assert.ok(existsSync(pluginFile('scripts', 'lib', 'empty.order')));
  assert.ok(existsSync(pluginFile('agents', 'code-reviewer.md')));
});
