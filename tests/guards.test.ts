import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import * as guard from './guards';

test('the plain guards tell the kinds apart', () => {
  const values = ['a', 1, true, null, undefined];
  assert.deepEqual(values.filter(guard.isText), ['a']);
  assert.deepEqual(values.filter(guard.isNumber), [1]);
  assert.deepEqual(values.filter(guard.isBoolean), [true]);
  assert.deepEqual(values.filter(guard.isNull), [null]);
});

test('a list, a map and a choice look at every value', () => {
  const texts = guard.listOfKind(guard.isText);
  assert.equal(texts(['a', 'b']), true);
  assert.equal(texts(['a', 1]), false);
  assert.equal(texts('a'), false);
  const numbers = guard.mapOfKind(guard.isNumber);
  assert.equal(numbers({ a: 1 }), true);
  assert.equal(numbers({ a: 'b' }), false);
  assert.equal(numbers([1]), false);
  const either = guard.either(guard.isText, guard.isNull);
  assert.deepEqual(['a', null, 1].filter(either), ['a', null]);
  assert.deepEqual([undefined, 'a', null].filter(guard.optional(guard.isText)), [undefined, 'a']);
});

test('a shape needs its keys, keeps the others, and refuses a wrong one', () => {
  const named = guard.shape({ name: guard.isText, note: guard.optional(guard.isText) });
  const value = { name: 'a', more: 1 };
  assert.deepEqual(guard.checked(value, named), { name: 'a', more: 1 });
  assert.equal(named({ name: 1 }), false);
  assert.equal(named({ name: 'a', note: 2 }), false);
  assert.equal(named({}), false);
  assert.equal(named(null), false);
  assert.throws(() => guard.checked([], named), /not what the test expects: \[\]/);
});

test('must, first and last give the value, and fail when there is none', () => {
  assert.equal(guard.must(0), 0);
  assert.throws(() => guard.must(null, 'the row'), /the row is not there/);
  assert.equal(guard.first([1, 2]), 1);
  assert.equal(guard.last([1, 2]), 2);
  assert.throws(() => guard.first([]), /a first entry is not there/);
  assert.throws(() => guard.last([]), /a last entry is not there/);
});

test('reasonOf is the reason of a refused call only', () => {
  assert.equal(guard.reasonOf({ allow: false, reason: 'closed' }), 'closed');
  assert.throws(() => guard.reasonOf({ allow: true }), /the call was allowed/);
});

test('portOf is the port of a listening server', async (t) => {
  const server = createServer();
  assert.throws(() => guard.portOf(server), /no port to listen on/);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => void server.close());
  assert.ok(guard.portOf(server) > 0);
});

test('dig follows the keys, and gives undefined where they stop', () => {
  assert.equal(guard.dig({ a: { b: [7] } }, 'a', 'b', '0'), 7);
  assert.equal(guard.dig({ a: null }, 'a', 'b'), undefined);
  assert.equal(guard.dig(undefined, 'a'), undefined);
});

test('without leaves the object as it was and drops only the key named', () => {
  const whole = { a: 1, b: 2 };
  assert.deepEqual(guard.without(whole, 'a'), { b: 2 });
  assert.deepEqual(guard.without(whole, 'gone'), whole);
  assert.deepEqual(Object.keys(whole), ['a', 'b']);
});
