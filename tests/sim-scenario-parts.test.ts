import { test } from 'node:test';
import assert from 'node:assert/strict';
import { put, tempProject } from './helpers';
import * as sim from './internals/sim/scenarios.mjs';

const keys = (broken) => broken.map(([key]) => key);
const LISTED = { door: { app: 1 }, mocks: { pay: {} }, services: { app: {} }, browser: { viewports: { phone: {} } } };

test('references are what stands between "{{" and the next "}}", when it looks like one', () => {
  assert.deepEqual(sim.referencesIn({ a: '{{ x.id }} {{Nope}} {{y}}', b: ['{{z}}', 3, null] }), ['x.id', 'y', 'z']);
  assert.deepEqual(sim.referencesIn('{{{x}}}'), []);
  assert.deepEqual(sim.referencesIn('{{a {{b}} c'), ['b']);
  assert.deepEqual(sim.referencesIn('{{ {{'.repeat(50000)), []);
});

test('a value nested past the limit is refused, so reading it cannot run out of stack', (t) => {
  const deep = (levels) => JSON.parse(`${'['.repeat(levels)}${']'.repeat(levels)}`);
  assert.deepEqual(sim.referencesIn(deep(1000)), []);
  assert.throws(() => sim.referencesIn(deep(1002)), RangeError);
  const root = tempProject(t);
  const match = `{"a":${'['.repeat(30000)}${']'.repeat(30000)}}`;
  put(root, 'sim/scenarios/deep.json', `{"title":"t","why":"w","manual":["m"],"steps":[{"kind":"receive","says":"s","service":"app","topic":"t","within":1,"match":${match}}]}`);
  assert.throws(() => sim.loadScenarios(root, { services: { app: {} } }), /deep\.json: file: is nested too deeply/);
});

test('a capture is known by its name from the next step on, even when what it keeps is wrong', () => {
  const step = { capture: { name: 'a', pick: {} } };
  assert.equal(sim.captureName(step), 'a');
  assert.equal(sim.captureName({ capture: { name: 'A' } }), null);
  assert.equal(sim.captureName(null), null);
  assert.deepEqual(keys(sim.captureBroken(step, (name) => name === 'a')), ['capture.name', 'capture.pick']);
  assert.deepEqual(sim.captureBroken({}, () => false), []);
});

test('what a step expects is checked field by field', () => {
  assert.deepEqual(sim.expectBroken('run', undefined), []);
  assert.deepEqual(keys(sim.expectBroken('run', { status: 1 })), ['expect']);
  assert.deepEqual(keys(sim.expectBroken('request', { status: [], json: { 'a b': 1 }, headers: { A: 'x' } })), ['expect.status', 'expect.json', 'expect.headers']);
  assert.deepEqual(keys(sim.expectBroken('run', { exit: 256, output: { contains: '' } })), ['expect.exit', 'expect.output']);
});

test('a fault says only what its action uses, and all of it', () => {
  assert.deepEqual(keys(sim.faultBroken({ action: 'melt' })), ['action']);
  assert.deepEqual(keys(sim.faultBroken({ action: { toString: 'x' } })), ['action']);
  assert.deepEqual(keys(sim.faultBroken({ action: 'stop', api: 'pay' })), ['api', 'service']);
  assert.deepEqual(keys(sim.faultBroken({ action: 'slow', api: 'pay', path: '/a', ms: 0 })), ['ms']);
  assert.deepEqual(keys(sim.faultBroken({ action: 'error', api: 'pay', path: '/a', status: 200 })), ['status']);
});

test('the values steps share are checked in the order they are reported', () => {
  const bad = { kind: 'request', timeout: 0, method: 'get', path: 'a', within: 0, every: 31, count: -1, topic: '-t', door: 'x', api: 'x', service: 'x' };
  assert.deepEqual(keys(sim.sharedBroken(bad, LISTED)), ['timeout', 'method', 'path', 'within', 'every', 'count', 'topic', 'door', 'api', 'service']);
  assert.deepEqual(sim.sharedBroken({ kind: 'fault', service: '{{a.b}}' }, LISTED), []);
});

test('each kind of step has its own rules', () => {
  assert.deepEqual(keys(sim.kindBroken({ kind: 'run', argv: ['ls', 'sleep 1'] }, LISTED)), ['argv']);
  assert.deepEqual(keys(sim.kindBroken({ kind: 'realtime', send: 1, match: {} }, LISTED)), ['send', 'match']);
  assert.deepEqual(keys(sim.kindBroken({ kind: 'browser', test: 'a/b.spec.mjs', viewport: 'tv' }, LISTED)), ['test', 'viewport']);
  assert.deepEqual(keys(sim.kindBroken({ kind: 'send', message: 1, body: { 'a b': 1 } }, LISTED)), ['message', 'body']);
});

test('a kind no step has is reported, and so is a name every object has', () => {
  const listed = { services: {}, mocks: {}, door: {}, isEarlier: () => false };
  const place = { label: 'step 1', isPoll: false };
  const found = sim.stepFound({ kind: 'nope', says: 'x' }, listed, place);
  assert.match(JSON.stringify(found), /must be one of/);
  for (const kind of ['constructor', '__proto__', 'toString']) {
    assert.match(JSON.stringify(sim.stepFound({ kind, says: 'x' }, listed, place)), /must be one of/, kind);
  }
  const polled = sim.stepFound({ kind: 'constructor' }, listed, { label: 'poll', isPoll: true });
  assert.match(JSON.stringify(polled), /must be one of/);
});
