import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readAll } from '../src/kernel/io/stdin';

test('input is joined as it arrives, a character cut across two chunks included', async () => {
  const bytes = Buffer.from('{"a":"é"}');
  const cut = bytes.indexOf(0xc3) + 1;
  const stream = Readable.from([bytes.subarray(0, cut), bytes.subarray(cut)], {
    objectMode: false,
  });
  assert.equal(await readAll(stream), '{"a":"é"}');
});

test('a byte order mark stays, and no input is an empty text', async () => {
  assert.equal(
    await readAll(Readable.from([Buffer.from('\uFEFF{}')], { objectMode: false })),
    '\uFEFF{}',
  );
  assert.equal(await readAll(Readable.from([], { objectMode: false })), '');
});
