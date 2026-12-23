// What a command left behind: every file and folder of the project, the home and the temp folder, before and after.
import { lstatSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';

const END = 0x06054b50;
const ENTRY = 0x02014b50;

// A zip holds times, so only the names it lists are compared.
export function zipNames(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || zip.readUInt32LE(end) !== END) return ['not a zip'];
  const names = [];
  const next = (at, left) => {
    if (!left || zip.readUInt32LE(at) !== ENTRY) return names.sort();
    const [name, extra, comment] = [28, 30, 32].map((offset) => zip.readUInt16LE(at + offset));
    names.push(zip.toString('utf8', at + 46, at + 46 + name));
    return next(at + 46 + name + extra + comment, left - 1);
  };
  return next(zip.readUInt32LE(end + 16), zip.readUInt16LE(end + 10));
}

const contents = (path) => (path.endsWith('.zip') ? `a zip of:\n${zipNames(readFileSync(path)).join('\n')}` : readFileSync(path, 'utf8'));

function walk(dir, rel, out) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const at = rel ? `${rel}/${name}` : name;
    const stat = lstatSync(path);
    if (at === 'project/.git') {
      // Of git's own folder only what phaseproof writes there.
      try {
        lstatSync(join(path, 'phaseproof'));
        out.set(`${at}/phaseproof/`, { text: null, time: 0 });
        walk(join(path, 'phaseproof'), `${at}/phaseproof`, out);
      } catch {
        // nothing of ours
      }
    } else if (stat.isSymbolicLink()) out.set(at, { text: `link to ${readlinkSync(path)}`, time: stat.mtimeMs });
    else if (stat.isDirectory()) {
      out.set(`${at}/`, { text: null, time: stat.mtimeMs });
      walk(path, at, out);
    } else out.set(at, { text: contents(path), time: stat.mtimeMs });
  }
}

export function snapshot(box) {
  const out = new Map();
  for (const name of ['project', 'home', 'temp']) walk(box[name], name, out);
  return out;
}

export function changes(before, after) {
  const found = [];
  for (const [path, now] of after) {
    const was = before.get(path);
    if (!was) found.push({ sign: '+', path, ...now });
    else if (was.text !== now.text) found.push({ sign: '~', path, ...now });
  }
  for (const [path] of before) if (!after.has(path)) found.push({ sign: '-', path, text: null, time: 0 });
  return found;
}
