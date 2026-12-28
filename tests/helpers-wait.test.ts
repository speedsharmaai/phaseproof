import { test } from 'node:test';
import assert from 'node:assert/strict';
import { range, slowest, waitFor } from './helpers';

test('range counts from the start up to the end, and is empty when there is nothing between', () => {
  assert.deepEqual(range(3), [0, 1, 2]);
  assert.deepEqual(range(4, 1), [1, 2, 3]);
  assert.deepEqual(range(1, 3), []);
});

test('waitFor returns once the thing has happened, and names it when it has not', async () => {
  const seen: number[] = [];
  await waitFor(() => seen.push(1) > 2, 5000, 'a third look');
  assert.equal(seen.length, 3);
  await assert.rejects(
    waitFor(() => false, 30, 'nothing'),
    /nothing did not happen in 30 ms/,
  );
});

test('slowest is the first case with the longest time', () => {
  const times: [string, number][] = [
    ['', 0],
    ['a', 5],
    ['b', 9],
    ['c', 9],
  ];
  assert.deepEqual(slowest(times), ['b', 9]);
});
