import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempProject } from './helpers';
import { mergedModel } from '../src/sim/io';

test('a merged model that cannot be read is an error, never a model with nothing to refuse', (t) => {
  const root = tempProject(t);
  const printing = (stdout: string, status = 0) => ({
    root,
    docker: { sync: () => ({ status, stdout, stderr: 'line one\nline two\n' }) },
  });
  assert.deepEqual(mergedModel(printing('{"services":{"a":{}}}'), ['c.yml']), { a: {} });
  assert.deepEqual(mergedModel(printing('{}'), ['c.yml']), {});
  assert.throws(() => mergedModel(printing('null'), ['c.yml']), /no readable services/);
  assert.throws(
    () => mergedModel(printing('{"services":{"a":null}}'), ['c.yml']),
    /no readable services/,
  );
  assert.throws(() => mergedModel(printing('', 1), ['c.yml']), /could not read c\.yml: line two$/);
});
