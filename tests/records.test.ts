import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reportCase, reportStep, runRecord } from './records';

test('a run record is whole, counts and is sealed until a test says otherwise', () => {
  const record = runRecord({ run: 'other', counts: false });
  assert.deepEqual([record.run, record.counts, record.seal.end.sealed], ['other', false, true]);
  assert.deepEqual([record.scenarios, record.images, record.why], [[], {}, []]);
  assert.equal('online' in record, false);
  assert.equal('browser' in record, false);
});

test('a report step and a report case keep what is given and leave the rest empty', () => {
  assert.deepEqual(reportStep({ says: 's', state: 'failed' }).state, 'failed');
  assert.deepEqual([reportStep().asked, reportStep().cleanup], [null, false]);
  const found = reportCase({ title: 't', traces: ['z'] });
  assert.deepEqual(
    [found.title, found.traces, found.shots, found.status],
    ['t', ['z'], [], 'passed'],
  );
});
