// What must never be in a proof report that is committed to a public repository.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { urlPasswords } from '../src/sim';
import { variants } from '../src/kernel';

// Account names that are also ordinary words. A home path still gives them away; the word alone says nothing.
const PLAIN_WORDS = new Set([
  'runner',
  'root',
  'user',
  'admin',
  'ubuntu',
  'node',
  'app',
  'test',
  'docker',
  'localhost',
]);
const HOME =
  /(?:\/Users\/|[A-Za-z]:\\{1,2}Users\\{1,2}|\/home\/(?!node\b|pwuser\b)|\/var\/folders\/)[A-Za-z0-9._-]+/;
const SECRET_LINE =
  /^[ \t-]*["']?[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|API_?KEY|PRIVATE_KEY)[A-Z0-9_]*["']?[ \t]*[:=][ \t]*["']?([^"'\s#]{4,})/gim;

export const composeSecrets = (text) => [
  ...new Set([
    ...[...text.matchAll(SECRET_LINE)].map((m) => m[1]).filter((v) => !v.startsWith('$')),
    ...urlPasswords(text).filter((v) => !v.startsWith('$')),
  ]),
];

// Where each entry of the central directory begins: each is as long as its own header says.
const entryStarts = (buffer, end) =>
  Array.from({ length: buffer.readUInt16LE(end + 10) })
    .reduce(
      (starts) => {
        const at = starts.at(-1);
        const names = [28, 30, 32].map((offset) => buffer.readUInt16LE(at + offset));
        starts.push(names.reduce((sum, length) => sum + length, at + 46));
        return starts;
      },
      [buffer.readUInt32LE(end + 16)],
    )
    .slice(0, -1);

// The entries of a zip file, read from its central directory.
export function unzip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]), buffer.length - 22);
  if (end < 0) throw new Error('not a zip file');
  return entryStarts(buffer, end).map((at) => {
    const crc = buffer.readUInt32LE(at + 16);
    const [method, packed, nameLength, local] = [
      buffer.readUInt16LE(at + 10),
      buffer.readUInt32LE(at + 20),
      buffer.readUInt16LE(at + 28),
      buffer.readUInt32LE(at + 42),
    ];
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const bytes = buffer.subarray(start, start + packed);
    return {
      name,
      data: method === 8 ? inflateRawSync(bytes) : bytes,
      crc,
      method,
    };
  });
}

export const reportFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .flatMap((e) => {
      const path = join(e.parentPath ?? e.path, e.name);
      const data = readFileSync(path);
      return e.name.endsWith('.zip')
        ? unzip(data).map((entry) => ({ name: `${path}!${entry.name}`, data: entry.data }))
        : [{ name: path, data }];
    });

const word = (value) =>
  new RegExp(`(?<![A-Za-z0-9])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i');

// What is wrong with these files, one line each. The value itself is never repeated.
export function leaks(files, { names = [], secrets = [] }) {
  const words = names.filter((n) => n.length >= 3 && !PLAIN_WORDS.has(n.toLowerCase())).map(word);
  const hidden = secrets.flatMap(variants);
  return files.flatMap(({ name, data }) => {
    const text = data.toString('utf8');
    return [
      HOME.test(text) && `${name}: holds a home folder path`,
      words.some((w) => w.test(text)) && `${name}: holds this machine's name or user`,
      hidden.some((s) => text.includes(s)) && `${name}: holds a secret the example sets`,
    ].filter(Boolean);
  });
}
