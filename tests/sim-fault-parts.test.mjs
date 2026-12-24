import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { put, tempProject } from './helpers.mjs';
import * as sim from './internals/sim/faults.mjs';

test('a fault action knows what undoes it and what docker calls it', () => {
  assert.equal(sim.startedBy('start'), 'stop');
  assert.equal(sim.startedBy('connect'), 'disconnect');
  assert.equal(sim.startedBy('stop'), undefined);
  assert.deepEqual(sim.dockerArgs('stop', 'x'), ['kill', 'x']);
  assert.deepEqual(sim.dockerArgs('resume', 'x'), ['unpause', 'x']);
  assert.throws(() => sim.dockerArgs('slow', 'x'), TypeError);
  assert.equal(new sim.FaultError('order', 'no').why, 'order');
});

test('a mock fault matches its path literally and answers as the action says', () => {
  const slow = sim.faultMapping('i', { action: 'slow', path: '/a.b', ms: 5, method: 'GET', json: { x: 1 } });
  assert.deepEqual(slow.request, { urlPathPattern: '/a\\.b(/.*)?', method: 'GET' });
  assert.deepEqual(slow.response, { status: 200, fixedDelayMilliseconds: 5, headers: { 'Content-Type': 'application/json' }, jsonBody: { x: 1 } });
  assert.deepEqual(sim.faultMapping('i', { action: 'error', path: '/', status: 503 }).response, { status: 503 });
  assert.deepEqual(sim.faultMapping('i', { action: 'drop', path: '/' }).response, { fault: 'CONNECTION_RESET_BY_PEER' });
  assert.throws(() => sim.faultMapping('i', { action: 'drop' }), TypeError);
});

test('a reconnected container must be on the sealed network alone and answer to its name', () => {
  const to = (networks) => ({ service: 'db', project: 'p', networks });
  assert.equal(sim.reconnectReason(to({ p_sealed: {} }), ['db']), null);
  assert.match(sim.reconnectReason(to({ p_sealed: {}, bridge: {} }), ['db']), /attached to p_sealed, bridge after/);
  assert.match(sim.reconnectReason(to({}), ['db']), /attached to no network/);
  assert.match(sim.reconnectReason(to({ p_sealed: {} }), ['other']), /no longer answers to its name/);
  assert.match(sim.reconnectReason(to({ p_sealed: {} }), undefined), /no longer answers/);
});

test('the ledger writes the faults that are on at every change and logs each one', (t) => {
  const root = tempProject(t);
  const ledger = sim.createLedger(root);
  const saved = () => JSON.parse(readFileSync(sim.faultFile(root), 'utf8'));
  const first = ledger.begin({ action: 'stop', service: 'db' }, 's');
  assert.equal(saved()[0].id, first.id);
  const second = ledger.begin({ action: 'drop', api: 'pay', mapping: 'm' }, 's');
  ledger.drop(second);
  assert.equal(saved().length, 1);
  assert.equal(ledger.log.length, 1);
  ledger.end(first, 'cleanup');
  assert.deepEqual(saved(), []);
  assert.equal(ledger.log[0].endedBy, 'cleanup');
  assert.equal(ledger.log[0].target, 'db');
});

test('screenshots are refused unless each is exactly what the helper writes, once', () => {
  const shot = { name: 'a', file: 'a.png', verdict: 'same' };
  assert.deepEqual(sim.checkShots([shot]), [shot]);
  assert.throws(() => sim.checkShots({}), /must be a list of at most 200/);
  assert.throws(() => sim.checkShots([{ ...shot, file: '../a.png' }]), /has an entry that is not/);
  assert.throws(() => sim.checkShots([shot, shot]), /two screenshots are both called a/);
  assert.throws(() => sim.checkShots([null]), /has an entry that is not/);
});

test('the files to keep are the shots, their diffs, and the videos and traces, named by step', () => {
  const where = { scenario: 's', step: 2 };
  const shots = [{ name: 'a', file: 'a.png', verdict: 'changed', diff: 'a.diff.png' }];
  const wanted = sim.wantedFiles(shots, ['results/My Test/video.webm', 'results/x/trace.zip', 'x/video.webm'], where);
  assert.deepEqual(wanted.map((each) => sim.keptName(each, where)), ['s.2.screenshot.a.png', 's.2.diff.a.png', 's.2.video.my-test.webm', 's.2.trace.x.zip']);
  assert.deepEqual(wanted[0].extra, { verdict: 'changed', diff: 's.2.diff.a.png' });
});

test('the newest three runs of a phase keep their evidence, and a protected one always does', () => {
  const runs = sim.listedRuns([{ run: 'a', phase: '1' }, { run: 'b', phase: '2' }, { run: 'c', phase: '1' }, { run: '../x', phase: '1' }, null, { run: 'd', phase: '1' }]);
  assert.equal(runs.length, 4);
  const { list, old } = sim.retain(runs, { phase: '1', run: 'e', protect: [] });
  assert.deepEqual(old, ['a']);
  assert.deepEqual(list.map((each) => each.run), ['b', 'c', 'd', 'e']);
  assert.deepEqual(sim.retain(runs, { phase: '1', run: 'e', protect: ['a'] }).old, []);
  assert.deepEqual(sim.listedRuns(null), []);
  assert.throws(() => sim.listedRuns({}), TypeError);
});

test('a copy is hashed from the bytes written, over more than one buffer', (t) => {
  const root = tempProject(t);
  const text = 'x'.repeat(3 * 1024 * 1024 + 7);
  put(root, 'in', text);
  const sha256 = createHash('sha256').update(text).digest('hex');
  assert.deepEqual(sim.copyHashed(join(root, 'in'), join(root, 'out')), { size: text.length, sha256 });
  assert.equal(sim.hashFile(join(root, 'out')), sha256);
  assert.deepEqual(sim.walk(root).map((file) => file.path), ['in', 'out']);
});
