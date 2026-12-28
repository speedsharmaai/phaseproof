// A plain zip writer on Node's own deflate, so there is nothing to install. No zip64: what would
// need it is refused.
import { deflateRawSync } from 'node:zlib';

const entryOfTable = (index: number): number =>
  Array.from({ length: 8 }).reduce<number>(
    (value) => (value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1),
    index,
  ) >>> 0;

const TABLE = new Uint32Array(256).map((_, index) => entryOfTable(index));

export const crc32 = (data: Uint8Array): number =>
  (data.reduce((value, byte) => (TABLE[(value ^ byte) & 0xff] ?? 0) ^ (value >>> 8), 0xffffffff) ^
    0xffffffff) >>>
  0;

// Every entry carries the same date (1980-01-01), so the same files give the same zip.
const DATE = 0x21;
const UTF8 = 0x0800;

type Field = readonly [size: 2 | 4, value: number];

const bytesOf = ([size, value]: Field): Buffer => {
  const out = Buffer.alloc(size);
  if (size === 2) out.writeUInt16LE(value);
  else out.writeUInt32LE(value);
  return out;
};

const fields = (values: readonly Field[]): Buffer => Buffer.concat(values.map(bytesOf));

export type ZipEntry = { readonly name: string; readonly data: Uint8Array };

type Packed = {
  readonly label: Buffer;
  readonly bytes: Uint8Array;
  readonly shared: readonly Field[];
  readonly local: Buffer;
};

// Names use "/".
const packed = ({ name, data }: ZipEntry): Packed => {
  const deflated = deflateRawSync(data);
  const isStored = deflated.length >= data.length;
  const bytes = isStored ? data : deflated;
  const label = Buffer.from(name.replaceAll('\\', '/'), 'utf8');
  const shared: readonly Field[] = [
    [2, 20],
    [2, UTF8],
    [2, isStored ? 0 : 8],
    [2, 0],
    [2, DATE],
    [4, crc32(data)],
    [4, bytes.length],
    [4, data.length],
    [2, label.length],
    [2, 0],
  ];
  return { label, bytes, shared, local: fields([[4, 0x04034b50], ...shared]) };
};

// Where each entry starts, and after the last of them where the directory does.
const offsetsOf = (entries: readonly Packed[]): readonly number[] => {
  const offsets = [0];
  for (const { local, label, bytes } of entries) {
    offsets.push((offsets.at(-1) ?? 0) + local.length + label.length + bytes.length);
  }
  return offsets;
};

const listing = ({ shared, label }: Packed, offset: number): readonly Buffer[] => [
  fields([[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]),
  label,
];

const ending = (count: number, size: number, offset: number): Buffer =>
  fields([
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, count],
    [2, count],
    [4, size],
    [4, offset],
    [2, 0],
  ]);

export type ZipLimits = { readonly maxBytes?: number; readonly maxEntries?: number };

export const zip = (
  entries: readonly ZipEntry[],
  { maxBytes = 0xfffffffe, maxEntries = 0xfffe }: ZipLimits = {},
): Buffer => {
  const tooBig = (): Error =>
    new Error(
      'the report is too large for a zip file (over 4 GB or 65,534 files). Share the folder another way',
    );
  if (entries.length > maxEntries || entries.some(({ data }) => data.length > maxBytes)) {
    throw tooBig();
  }
  const all = entries.map(packed);
  const offsets = offsetsOf(all);
  const offset = offsets.at(-1) ?? 0;
  if (offset > maxBytes) throw tooBig();
  const directory = all.flatMap((entry, i) => listing(entry, offsets[i] ?? 0));
  const size = directory.reduce((total, part) => total + part.length, 0);
  const body = all.flatMap(({ local, label, bytes }) => [local, label, bytes]);
  return Buffer.concat([...body, ...directory, ending(entries.length, size, offset)]);
};
