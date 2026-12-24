import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from './internals/sim/mocks.mjs';

test('a property of an empty value is nothing, and of anything else what reading it gives', () => {
  assert.equal(sim.propertyOf(null, 'a'), undefined);
  assert.equal(sim.propertyOf(undefined, 'a'), undefined);
  assert.equal(sim.propertyOf('ab', 'length'), 2);
  assert.equal(sim.propertyOf({ a: 1 }, 'a'), 1);
});

test('one value of a spec is a quoted or plain word, and what is not read says so', () => {
  assert.equal(sim.scalar(' 12 '), 12);
  assert.equal(sim.scalar("'it''s'"), "it's");
  assert.equal(sim.scalar('"a\\qb"'), 'a\\qb');
  assert.equal(sim.scalar('~'), null);
  assert.equal(sim.scalar('false'), false);
  assert.throws(() => sim.scalar('"open'), sim.SpecError);
  assert.throws(() => sim.scalar('|'), sim.SpecError);
});

test('a [ ] or { } value is read to any depth, and one that does not close is refused', () => {
  assert.deepEqual(sim.readFlow('{a: [1, "b,]", {c: d}], "e": }'), { a: [1, 'b,]', { c: 'd' }], e: null });
  const depth = 20000;
  const inner = sim.readFlow(`${'['.repeat(depth)}${']'.repeat(depth)}`);
  assert.equal(Array.isArray(inner), true);
  assert.throws(() => sim.readFlow('[1, 2'), /a \[ that is never closed/);
  assert.throws(() => sim.readFlow('{a: 1'), /a \{ that is never closed/);
  assert.throws(() => sim.readFlow('[a] b'), /unexpected text after a value: b/);
});

test('a } where a list waits for an item is refused, where it was once read for ever', () => {
  for (const text of ['a: [}', 'a: [1, }', 'a: [[]}']) assert.throws(() => sim.parseSpec(text), /unexpected text after a value: \}/);
});

test('deeply indented blocks are read without running out of stack', () => {
  const text = Array.from({ length: 5000 }, (_, i) => `${' '.repeat(i)}k:`).join('\n');
  assert.ok(sim.parseSpec(text).k);
});
