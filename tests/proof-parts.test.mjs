import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { crc32, parseProofArgs, ReportRefusal, USAGE, zip } from './internals/proof/index.mjs';

const refuses = (args, message = USAGE) => assert.throws(() => parseProofArgs(args), (e) => e instanceof ReportRefusal && e.message === message, args.join(' '));

test('the words of proof are read in any order, and what is not one of them is refused', () => {
  assert.deepEqual(parseProofArgs([]), { run: true, zip: false, single: false, out: null, before: [] });
  assert.deepEqual(parseProofArgs(['--zip', '--out', 'r', '--single-file', '--before-image', 'a=1', '--before-image', '--odd']), { run: true, zip: true, single: true, out: 'r', before: ['--before-image', 'a=1', '--before-image', '--odd'] });
  assert.equal(parseProofArgs(['--no-run']).run, false);
  for (const args of [['--out'], ['--out', ''], ['--out', '--zip'], ['--out', 'a', '--out', 'b'], ['--before-image'], ['--before-image', ''], ['--online'], ['zip'], ['--zip', 'x']]) refuses(args);
  refuses(['--no-run', '--before-image', 'a=1'], '--no-run starts nothing, so it takes no --before-image');
  refuses(['--no-run', '--before-image', 'a=1', '--out', 'a', '--out', 'b']);
});

// Reads a zip back from its directory, the way an unzipper does.
const unzip = (bytes) => {
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const names = [];
  for (let at = bytes.readUInt32LE(end + 16), i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    const length = bytes.readUInt16LE(at + 28);
    const offset = bytes.readUInt32LE(at + 42);
    const size = bytes.readUInt32LE(at + 20);
    const start = offset + 30 + bytes.readUInt16LE(offset + 26);
    const held = bytes.subarray(start, start + size);
    const data = bytes.readUInt16LE(at + 10) === 8 ? inflateRawSync(held) : held;
    assert.equal(crc32(data), bytes.readUInt32LE(at + 16));
    names.push([bytes.toString('utf8', at + 46, at + 46 + length), data.toString('utf8'), bytes.readUInt16LE(at + 10)]);
    at += 46 + length;
  }
  return names;
};

test('a zip holds each file packed or as it is, whichever is smaller, and can be read back', () => {
  const long = 'again '.repeat(200);
  const made = zip([{ name: 'a\\b.txt', data: Buffer.from(long) }, { name: 'é', data: Buffer.from('x') }, { name: 'empty', data: Buffer.alloc(0) }]);
  assert.deepEqual(unzip(made), [['a/b.txt', long, 8], ['é', 'x', 0], ['empty', '', 0]]);
  assert.deepEqual(unzip(zip([])), []);
  assert.throws(() => zip([{ name: 'a', data: Buffer.alloc(10) }], { maxBytes: 20 }), /too large for a zip/, 'the headers count too');
});
