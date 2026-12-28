import { test } from 'node:test';
import assert from 'node:assert/strict';
import { put, tempProject } from './helpers';
import { INSTALL_TOOLING } from './run.mjs';
import { missingTools } from '../tooling/installed.ts';
import { textValue } from '../src/kernel';

test('a clone without the build tools is told how to install them', (t) => {
  const root = tempProject(t);
  assert.match(textValue(missingTools(root)), /not installed/);
  assert.ok(missingTools(root)?.includes(INSTALL_TOOLING));
  put(root, 'tooling/node_modules/esbuild/package.json', '{}');
  assert.equal(missingTools(root), null);
});
