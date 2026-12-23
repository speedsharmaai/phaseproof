// What a command left behind: every file and folder of the project, the home and the temp folder, before and after.
import { lstatSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';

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
    } else out.set(at, { text: readFileSync(path, 'utf8'), time: stat.mtimeMs });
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
