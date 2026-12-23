// The closed list of values that differ from run to run. A recording hides only the ones the test lists for it.
import { createHash } from 'node:crypto';
import { realpathSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WINDOWS } from './sandbox.mjs';

const SLACK_MS = 60000;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `sandbox` is never listed by a recording: it is here so that a hash of anything under it counts as differing.
// The same folder as printed by Node, by git (forward slashes), inside JSON (once or twice) and as a file URL.
function pathPattern(path, windows) {
  const parts = path.split(/[\\/]/).map(escape).join('(?:\\\\{1,4}|/)');
  return new RegExp(`(?:${escape(pathToFileURL(path).href)}|${parts})`, windows ? 'gi' : 'g');
}

function pathsOf(box, windows) {
  const node = [join(box.shared.bin, windows ? 'node.exe' : 'node'), realpathSync.native(process.execPath), process.execPath];
  return [
    ...node.map((path) => ['node-program', path]),
    ['plugin', box.shared.plugin],
    ['project', box.project],
    ['temp', box.temp],
    ['sandbox', box.root],
  ].sort(([, a], [, b]) => b.length - a.length);
}

// Values with a number: the same value gets the same number within one case, so a mix-up still shows.
const NUMBERED = {
  'run-id': [/(?<=\b(?:up|compare|phase-(?:\d\d|none)-(?:after|before|online))-)[0-9a-f]{8}\b/g],
  'sim-project': [/(?<=\bpp-sim-)[0-9a-f]{8}/g],
  'project-key': [/(?<=\.git\/phaseproof\/)[0-9a-f]{12}(?=-)/g],
  'out-dir': [/(?<=phaseproof-out-)\w{6}/g],
};
// A port is hidden only when it is one the test itself opened, so any other port a command is given or prints shows.
const portPattern = (port) => new RegExp(`(?<![\\w.])${port}(?!\\w)`, 'g');

// These are made anew for every case. One that two cases share is not random any more, and hiding it would hide that.
const FRESH = ['run-id', 'sim-project', 'project-key', 'out-dir'];
export function repeated(seen, masker) {
  const values = FRESH.flatMap((name) => masker.values(name).map((value) => `${name} ${value}`));
  const again = values.filter((value) => seen.has(value));
  for (const value of values) seen.add(value);
  return again;
}
// phaseproof warns below 5 GB. The room above it keeps a disk near the limit from failing the test.
const AMPLE = 6 * 1024 ** 3;
const littleRoom = (path) => {
  const free = statfsSync(path);
  return free.bavail * free.bsize < AMPLE;
};

// Values without one: two of them can be equal in one run and differ in the next.
const DURATIONS = [/(?<=\()\d+(?= ms\))/g, /(?<="ms": )\d+/g, /\b\d+\.\d(?=s, round )/g, /(?<=healthy in |failed, in |^ {4})\d+(?= s$)/gm, /(?<=&middot; |<td[^<>]*>)\d+(?:\.\d)? m?s(?=<)/g];
const HASH = /\b(?:[0-9a-f]{64}|[0-9a-f]{16})\b/g;
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const sorted = (v) => (Array.isArray(v) ? `[${v.map(sorted).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${sorted(v[k])}`).join(',')}}` : JSON.stringify(v));
const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// Every way phaseproof makes a hash out of a file: the whole file, the value written compactly, one line of a log,
// the hook entry an install recorded, and the id of a report. The order here is the order of choice when two give one hash.
function hashesOf(text) {
  const value = parsed(text);
  const compact = value === null ? [] : [['compact JSON', sha256(JSON.stringify(value))]];
  const lines = text.split('\n').flatMap((line, i) => (line ? [[`line ${i + 1}`, sha256(line)]] : []));
  // The record of an allowed reviewer holds its settings and, with them, their hash. Only the settings decide whether
  // that hash differs, so they are returned with it.
  const settings = Object.values(value?.providers ?? {}).flatMap((p) => (p?.settings ? [['provider settings', sha256(sorted(p.settings)), sorted(p.settings)]] : []));
  // An approval lists its hosts by name only.
  const groups = Object.values(value?.hosts ?? {}).flatMap((h) => (h.files ?? []).flatMap((f) => (f.groups ? [['hook entry', sha256(sorted(f.groups))]] : [])));
  const report = Array.isArray(value?.runs) && value.phase ? [['report id', sha256(JSON.stringify([value.runs, value.phase])).slice(0, 16)]] : [];
  return [['file text', sha256(text)], ...compact, ...lines, ...groups, ...settings, ...report];
}
const RANKS = ['file text', 'compact JSON', 'line', 'hook entry', 'provider settings', 'report id'];
const rank = (form) => RANKS.findIndex((known) => form.startsWith(known));

const ISO = /\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?Z| \d\d:\d\d UTC)/g;
const MTIME = /(?<="mtime": ?)\d{13}(?:\.\d+)?/g;

export function makeMasker(box, allowed, since, { windows = WINDOWS, lowDisk } = {}) {
  const patterns = { ...NUMBERED, 'door-port': (box.ports ?? []).map(portPattern) };
  const used = new Set();
  const numbers = new Map();
  const note = (name, value) => {
    used.add(name);
    return value;
  };
  const current = (ms) => ms >= since - SLACK_MS && ms <= Date.now() + SLACK_MS;
  const numbered = (name, value) => {
    const seen = numbers.get(name) ?? new Map();
    numbers.set(name, seen);
    if (!seen.has(value)) seen.set(value, seen.size + 1);
    return note(name, `<${name}-${seen.get(value)}>`);
  };
  const all = pathsOf(box, windows).map(([name, path]) => [name, pathPattern(path, windows)]);
  const paths = all.filter(([name]) => allowed.includes(name));
  // A hash is hidden only when what it was made from holds a value that differs between runs.
  const derived = new Map();
  const labels = new Map();
  const differs = (text) =>
    all.some(([, pattern]) => text.search(pattern) !== -1) ||
    patterns['door-port'].some((pattern) => text.search(pattern) !== -1) ||
    (text.match(ISO) ?? []).some((found) => current(Date.parse(found.replace(' UTC', 'Z').replace(' ', 'T')))) ||
    NUMBERED['run-id'].some((pattern) => text.search(pattern) !== -1);
  const better = (a, b) => rank(a.form) - rank(b.form) || (sortKey(a.path) < sortKey(b.path) ? -1 : sortKey(a.path) > sortKey(b.path) ? 1 : 0);
  const learn = (files) => {
    for (const [path, { text }] of files) {
      if (text === null || !differs(text)) continue;
      for (const [form, hash, from = text] of hashesOf(text)) {
        if (!differs(from)) continue;
        const origin = { form, path };
        if (!derived.has(hash) || better(origin, derived.get(hash)) < 0) derived.set(hash, origin);
      }
    }
  };
  // The first origin a hash was shown with stays its name for the whole case.
  const origin = (hash) => {
    if (!labels.has(hash)) {
      const { form, path } = derived.get(hash);
      labels.set(hash, `<derived-hash-${labels.size + 1}: ${form} of ${mask(path)}>`);
    }
    return note('derived-hash', labels.get(hash));
  };

  // On Windows the separators that follow a hidden folder are turned around, and nowhere else. `NUL` and a number mark
  // a folder just hidden: the backslashes of its separators, or 0 for a forward slash. JSON writes a path with two or four,
  // so there a single backslash starts an escape, such as a new line, and is not a separator.
  // A folder's own path can end in a separator. An odd run of backslashes also holds an escape: before a quote the whole
  // run is left alone, and before a letter the last one is.
  const separator = (run, next) => {
    if (run === '/') return run;
    const odd = run.length % 2 === 1;
    if (!run || (odd && next === '"')) return run;
    if (odd && /[bfnrtu]/.test(next ?? '')) return run.length === 1 ? run : '/\\';
    return '/';
  };
  const depth = (found) => {
    const first = found.match(/\\+|\//)?.[0];
    return !first || first === '/' ? 0 : first.length;
  };
  const followed = (backslashes) => {
    const step = backslashes ? `(?:\\\\{${backslashes}}|/)` : '/';
    // A name may hold a value hidden before this, as the folder a review is written to does.
    const name = '(?:[\\w.@-]|<[a-z-]+-\\d+>)+';
    return new RegExp(`(<(?:plugin|project|temp)>)\0${backslashes}((?:${step}${name})*)(\\\\*|/)(?=(["bfnrtu])?)`, 'g');
  };
  const turned = (_, mask, rest, end, next) => `${mask}${rest.replace(/\\+/g, '/')}${separator(end, next)}`;
  const tidy = (text) =>
    windows
      ? [0, 1, 2, 4]
          .reduce((now, backslashes) => now.replace(followed(backslashes), turned), text)
          .replaceAll(/\0\d/g, '')
          .replace(/\.phaseproof(?:\\{1,4}[\w.-]+)+/g, (rel) => rel.replace(/\\+/g, '/'))
      : text;

  // Only a full disk makes `doctor` print this, so the line goes when the test finds the disk full too, and only then.
  const disk = (text) =>
    allowed.includes('low-disk')
      ? text.replace(/^.*less than 5 GB of disk is free in .*\n/gm, (line) => ((lowDisk ?? littleRoom(box.root)) ? note('low-disk', '') : line))
      : text;

  const mask = (input) => {
    const hidden = (name) => (found) => note(name, windows ? `<${name}>\0${depth(found)}` : `<${name}>`);
    const replaced = paths.reduce((text, [name, pattern]) => text.replace(pattern, hidden(name)), disk(input));
    const timed = allowed.includes('time')
      ? replaced
          .replace(ISO, (found) => (current(Date.parse(found.replace(' UTC', 'Z').replace(' ', 'T'))) ? note('time', '<time>') : found))
          .replace(MTIME, (found) => (current(Number(found)) ? note('time', '<time>') : found))
      : replaced;
    const lasted = allowed.includes('duration') ? DURATIONS.reduce((text, pattern) => text.replace(pattern, () => note('duration', '<duration>')), timed) : timed;
    const counted = Object.entries(patterns)
      .filter(([name]) => allowed.includes(name))
      .reduce((text, [name, list]) => list.reduce((now, pattern) => now.replace(pattern, (found) => numbered(name, found)), text), lasted);
    const version = allowed.includes('node-version') ? counted.replaceAll(`Node ${process.versions.node}`, () => `Node ${note('node-version', '<node-version>')}`) : counted;
    const hashed = allowed.includes('derived-hash') ? version.replace(HASH, (found) => (derived.has(found) ? origin(found) : found)) : version;
    return tidy(hashed);
  };
  // For putting files in an order that does not depend on the values being hidden.
  const sortKey = (path) => Object.values(patterns).flat().reduce((text, pattern) => text.replace(pattern, '*'), path);
  const values = (name) => [...(numbers.get(name)?.keys() ?? [])];
  return { mask, sortKey, learn, used, values };
}
