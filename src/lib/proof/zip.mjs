// A plain zip writer on Node's own deflate, so there is nothing to install. No zip64: what would need it is refused.
import { deflateRawSync } from 'node:zlib';

const TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Every entry carries the same date (1980-01-01), so the same files give the same zip.
const DATE = 0x21;
const UTF8 = 0x0800;

const fields = (values) => {
  const b = Buffer.alloc(values.reduce((n, [size]) => n + size, 0));
  let at = 0;
  for (const [size, value] of values) {
    if (size === 2) b.writeUInt16LE(value, at);
    else b.writeUInt32LE(value, at);
    at += size;
  }
  return b;
};

// entries: [{name, data}]. Names use "/".
export function zip(entries, { maxBytes = 0xfffffffe, maxEntries = 0xfffe } = {}) {
  const tooBig = () => new Error('the report is too large for a zip file (over 4 GB or 65,534 files). Share the folder another way');
  if (entries.length > maxEntries) throw tooBig();
  const body = [];
  const directory = [];
  let offset = 0;
  for (const { name, data } of entries) {
    if (data.length > maxBytes) throw tooBig();
    const packed = deflateRawSync(data);
    const stored = packed.length >= data.length;
    const bytes = stored ? data : packed;
    const label = Buffer.from(name.replaceAll('\\', '/'), 'utf8');
    const shared = [[2, 20], [2, UTF8], [2, stored ? 0 : 8], [2, 0], [2, DATE], [4, crc32(data)], [4, bytes.length], [4, data.length], [2, label.length], [2, 0]];
    const local = fields([[4, 0x04034b50], ...shared]);
    directory.push(fields([[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), label);
    body.push(local, label, bytes);
    offset += local.length + label.length + bytes.length;
    if (offset > maxBytes) throw tooBig();
  }
  const size = directory.reduce((n, b) => n + b.length, 0);
  const end = fields([[4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, size], [4, offset], [2, 0]]);
  return Buffer.concat([...body, ...directory, end]);
}
