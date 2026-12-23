import { closeSync, constants, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, writeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ppPath, readJson, writeJson } from '../project.mjs';

export const KEEP_RUNS = 3;
export const LARGE_VIDEO = 50 * 1024 * 1024;
export const LIMITS = { entries: 3000, depth: 8, file: 1024 * 1024 * 1024, index: 256 * 1024, shots: 200 };
const SHOT = /^[a-z0-9][a-z0-9-]{0,40}$/;
const VERDICTS = ['written', 'same', 'changed', 'new'];
const SLUG = /[^a-z0-9._-]+/g;

export class EvidenceError extends Error {}

export function hashFile(path) {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  const fd = openSync(path, 'r');
  try {
    for (let n = readSync(fd, buffer, 0, buffer.length, null); n > 0; n = readSync(fd, buffer, 0, buffer.length, null)) hash.update(buffer.subarray(0, n));
  } finally {
    closeSync(fd);
  }
  return hash.digest('hex');
}

// One read of the bytes: they are hashed and written from the same buffer, and the size is what was written, so a file swapped after the copy is
// not vouched for. A symbolic link at the source is refused where the system can (O_NOFOLLOW).
export function copyHashed(from, to) {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  const source = openSync(from, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let target;
  let size = 0;
  try {
    rmSync(to, { force: true });
    target = openSync(to, 'wx');
    for (let n = readSync(source, buffer, 0, buffer.length, null); n > 0; n = readSync(source, buffer, 0, buffer.length, null)) {
      hash.update(buffer.subarray(0, n));
      writeSync(target, buffer, 0, n);
      size += n;
    }
  } finally {
    closeSync(source);
    if (target !== undefined) closeSync(target);
  }
  return { size, sha256: hash.digest('hex') };
}

// The regular files under a folder the container wrote: no symbolic link is followed or listed, and the walk has a depth and a count limit,
// because everything in there was written by code the agent wrote.
export function walk(root) {
  const found = [];
  const todo = [['', 0]];
  while (todo.length) {
    const [rel, depth] = todo.pop();
    let names;
    try {
      names = readdirSync(join(root, rel)).sort();
    } catch {
      continue;
    }
    for (const name of names) {
      const path = rel ? `${rel}/${name}` : name;
      if (found.length >= LIMITS.entries) throw new EvidenceError(`the browser left more than ${LIMITS.entries} files`);
      let st;
      try {
        st = lstatSync(join(root, path));
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        if (depth < LIMITS.depth) todo.push([path, depth + 1]);
      } else if (st.isFile()) found.push({ path, size: st.size });
    }
  }
  return found.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

// shots/index.json, written by the test's helper: [{name, file, verdict, diff?}]. Anything that is not exactly that shape is refused.
export function readShots(raw) {
  let text;
  try {
    const st = lstatSync(join(raw, 'shots', 'index.json'));
    if (!st.isFile() || st.size > LIMITS.index) throw new EvidenceError(`shots/index.json is larger than ${LIMITS.index / 1024} KB`);
    text = readFileSync(join(raw, 'shots', 'index.json'), 'utf8');
  } catch (e) {
    if (e instanceof EvidenceError) throw e;
    return [];
  }
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    throw new EvidenceError('shots/index.json is not valid JSON');
  }
  if (!Array.isArray(list) || list.length > LIMITS.shots) throw new EvidenceError(`shots/index.json must be a list of at most ${LIMITS.shots} screenshots`);
  const names = new Set();
  for (const s of list) {
    const ok = s !== null && typeof s === 'object' && typeof s.name === 'string' && SHOT.test(s.name) && s.file === `${s.name}.png` && VERDICTS.includes(s.verdict) && (s.diff === undefined || s.diff === `${s.name}.diff.png`);
    if (!ok) throw new EvidenceError('shots/index.json has an entry that is not {name, file, verdict, diff}');
    if (names.has(s.name)) throw new EvidenceError(`two screenshots are both called ${s.name}: each needs its own name`);
    names.add(s.name);
  }
  return list;
}

// Copies what the browser left into the evidence folder, named by scenario and step, and hashes each file after the copy.
export function collect(raw, evidence, { scenario, step }) {
  const files = new Map(walk(raw).map((f) => [f.path, f.size]));
  const entries = [];
  const keep = (kind, name, from, extra = {}) => {
    const seen = files.get(from);
    if (seen === undefined) throw new EvidenceError(`${from} is missing, or is a link and not a file, so the ${kind} "${name}" cannot be kept`);
    if (seen > LIMITS.file) throw new EvidenceError(`${from} is larger than ${LIMITS.file / 1024 ** 3} GB, so the ${kind} "${name}" cannot be kept`);
    const ext = from.slice(from.lastIndexOf('.'));
    const file = `${scenario}.${step}.${kind}.${name}${ext}`;
    mkdirSync(evidence, { recursive: true });
    let copied;
    try {
      copied = copyHashed(join(raw, from), join(evidence, file));
    } catch {
      throw new EvidenceError(`${from} could not be read as a plain file, so the ${kind} "${name}" cannot be kept`);
    }
    const { size, sha256 } = copied;
    entries.push({ kind, name, scenario, step, file, size, sha256, ...(kind === 'video' && size > LARGE_VIDEO ? { large: true } : {}), ...extra });
  };
  for (const s of readShots(raw)) {
    keep('screenshot', s.name, `shots/${s.file}`, { verdict: s.verdict, ...(s.diff ? { diff: `${scenario}.${step}.diff.${s.name}.png` } : {}) });
    if (s.diff) keep('diff', s.name, `shots/${s.diff}`);
  }
  for (const [path] of files) {
    const m = /^results\/(?:.*\/)?([^/]+)\/(video\.webm|trace\.zip)$/.exec(path);
    if (m) keep(m[2] === 'video.webm' ? 'video' : 'trace', m[1].toLowerCase().replace(SLUG, '-').slice(0, 80) || 'test', path);
  }
  const seen = new Set();
  for (const e of entries) {
    if (seen.has(e.file)) throw new EvidenceError(`two files would be named ${e.file}: the tests need different names`);
    seen.add(e.file);
  }
  return entries;
}

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const orderFile = (root) => ppPath(root, 'runs', 'sim-evidence.json');

// The newest KEEP_RUNS runs of a phase keep their evidence; older folders go. "Newest" is the place in this list, which only grows at its end:
// two runs in the same millisecond are not ordered by a clock.
export function keepNewest(root, phase, run, cacheDir, protect = []) {
  // A run folder with no record is one that was cut off before it wrote one (a signal): nothing else would ever remove it.
  let names = [];
  try {
    if (!lstatSync(cacheDir).isSymbolicLink()) names = readdirSync(cacheDir);
  } catch {
    // no cache yet
  }
  for (const name of names) {
    if (name !== run && !protect.includes(name) && !existsSync(ppPath(root, 'runs', 'sim', `${name}.json`))) rmSync(join(cacheDir, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  const list = (readJson(orderFile(root), []) ?? []).filter((r) => r && typeof r.run === 'string' && RUN_ID.test(r.run));
  if (!list.some((r) => r.run === run)) list.push({ phase: String(phase), run });
  const mine = list.filter((r) => r.phase === String(phase));
  const old = mine.slice(0, Math.max(0, mine.length - KEEP_RUNS)).filter((r) => !protect.includes(r.run));
  for (const r of old) rmSync(join(cacheDir, r.run, 'evidence'), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  writeJson(orderFile(root), list.filter((r) => !old.some((o) => o.run === r.run)));
  return old.map((r) => r.run);
}
