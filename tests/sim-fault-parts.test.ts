import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { put, tempProject, parsed, isList } from './helpers';
import {
  startedBy,
  dockerArgs,
  FaultError,
  reconnectReason,
} from '../src/sim/scenarios/fault-types';
import { faultMapping } from '../src/sim/scenarios/fault-mapping';
import { createLedger } from '../src/sim/io/scenarios/fault-ledger';
import { faultFile, copyHashed, hashFile, walk } from '../src/sim/io';
import { checkShots, wantedFiles, keptName } from '../src/sim/browser/evidence';
import { listedRuns, retain } from '../src/sim/browser/retention';
import { textValue } from '../src/kernel';
import { dig } from './guards';

test('a fault action knows what undoes it and what docker calls it', () => {
  assert.equal(startedBy('start'), 'stop');
  assert.equal(startedBy('connect'), 'disconnect');
  assert.equal(startedBy('stop'), undefined);
  assert.deepEqual(dockerArgs('stop', 'x'), ['kill', 'x']);
  assert.deepEqual(dockerArgs('resume', 'x'), ['unpause', 'x']);
  assert.throws(() => dockerArgs('slow', 'x'), TypeError);
  assert.equal(new FaultError('order', 'no').why, 'order');
});

test('a mock fault matches its path literally and answers as the action says', () => {
  const slow = faultMapping('i', {
    action: 'slow',
    path: '/a.b',
    ms: 5,
    method: 'GET',
    json: { x: 1 },
  });
  assert.deepEqual(dig(slow, 'request'), { urlPathPattern: '/a\\.b(/.*)?', method: 'GET' });
  assert.deepEqual(dig(slow, 'response'), {
    status: 200,
    fixedDelayMilliseconds: 5,
    headers: { 'Content-Type': 'application/json' },
    jsonBody: { x: 1 },
  });
  assert.deepEqual(
    dig(faultMapping('i', { action: 'error', path: '/', status: 503 }), 'response'),
    {
      status: 503,
    },
  );
  assert.deepEqual(dig(faultMapping('i', { action: 'drop', path: '/' }), 'response'), {
    fault: 'CONNECTION_RESET_BY_PEER',
  });
  assert.throws(() => faultMapping('i', { action: 'drop' }), TypeError);
});

test('a reconnected container must be on the sealed network alone and answer to its name', () => {
  const to = (networks: Readonly<Record<string, object>>) => ({
    service: 'db',
    project: 'p',
    networks,
  });
  assert.equal(reconnectReason(to({ p_sealed: {} }), ['db']), null);
  assert.match(
    textValue(reconnectReason(to({ p_sealed: {}, bridge: {} }), ['db'])),
    /attached to p_sealed, bridge after/,
  );
  assert.match(textValue(reconnectReason(to({}), ['db'])), /attached to no network/);
  assert.match(
    textValue(reconnectReason(to({ p_sealed: {} }), ['other'])),
    /no longer answers to its name/,
  );
  assert.match(textValue(reconnectReason(to({ p_sealed: {} }), undefined)), /no longer answers/);
});

test('the ledger writes the faults that are on at every change and logs each one', (t) => {
  const root = tempProject(t);
  const ledger = createLedger(root);
  const saved = () => parsed(readFileSync(faultFile(root), 'utf8'), isList);
  const first = ledger.begin({ action: 'stop', service: 'db' }, 's');
  assert.equal(dig(saved(), '0', 'id'), first.id);
  const second = ledger.begin({ action: 'drop', api: 'pay', mapping: 'm' }, 's');
  ledger.drop(second);
  assert.equal(saved().length, 1);
  assert.equal(ledger.log.length, 1);
  ledger.end(first, 'cleanup');
  assert.deepEqual(saved(), []);
  assert.equal(ledger.log[0]?.endedBy, 'cleanup');
  assert.equal(ledger.log[0]?.target, 'db');
});

test('screenshots are refused unless each is exactly what the helper writes, once', () => {
  const shot = { name: 'a', file: 'a.png', verdict: 'same' };
  assert.deepEqual(checkShots([shot]), [shot]);
  assert.throws(() => checkShots({}), /must be a list of at most 200/);
  assert.throws(() => checkShots([{ ...shot, file: '../a.png' }]), /has an entry that is not/);
  assert.throws(() => checkShots([shot, shot]), /two screenshots are both called a/);
  assert.throws(() => checkShots([null]), /has an entry that is not/);
});

test('the files to keep are the shots, their diffs, and the videos and traces, named by step', () => {
  const where = { scenario: 's', step: 2 };
  const shots = [{ name: 'a', file: 'a.png', verdict: 'changed', diff: 'a.diff.png' }];
  const wanted = wantedFiles(
    shots,
    ['results/My Test/video.webm', 'results/x/trace.zip', 'x/video.webm'],
    where,
  );
  assert.deepEqual(
    wanted.map((each) => keptName(each, where)),
    ['s.2.screenshot.a.png', 's.2.diff.a.png', 's.2.video.my-test.webm', 's.2.trace.x.zip'],
  );
  assert.deepEqual(wanted[0]?.extra, { verdict: 'changed', diff: 's.2.diff.a.png' });
});

test('the newest three runs of a phase keep their evidence, and a protected one always does', () => {
  const runs = listedRuns([
    { run: 'a', phase: '1' },
    { run: 'b', phase: '2' },
    { run: 'c', phase: '1' },
    { run: '../x', phase: '1' },
    null,
    { run: 'd', phase: '1' },
  ]);
  assert.equal(runs.length, 4);
  const { list, old } = retain(runs, { phase: '1', run: 'e', protect: [] });
  assert.deepEqual(old, ['a']);
  assert.deepEqual(
    list.map((each) => each.run),
    ['b', 'c', 'd', 'e'],
  );
  assert.deepEqual(retain(runs, { phase: '1', run: 'e', protect: ['a'] }).old, []);
  assert.deepEqual(listedRuns(null), []);
  assert.throws(() => listedRuns({}), TypeError);
});

test('a copy is hashed from the bytes written, over more than one buffer', (t) => {
  const root = tempProject(t);
  const text = 'x'.repeat(3 * 1024 * 1024 + 7);
  put(root, 'in', text);
  const sha256 = createHash('sha256').update(text).digest('hex');
  assert.deepEqual(copyHashed(join(root, 'in'), join(root, 'out')), { size: text.length, sha256 });
  assert.equal(hashFile(join(root, 'out')), sha256);
  assert.deepEqual(
    walk(root).map((file) => file.path),
    ['in', 'out'],
  );
});
