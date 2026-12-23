// The closed list of values that differ from run to run. A recording hides only the ones the test lists for it.
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WINDOWS } from './sandbox.mjs';

const SLACK_MS = 60000;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `sandbox` is never listed by a recording: it is here so that a hash of anything under it counts as differing.
// The same folder as printed by Node, by git (forward slashes), inside JSON (once or twice) and as a file URL.
function pathPattern(path) {
  const parts = path.split(/[\\/]/).map(escape).join('(?:\\\\{1,4}|/)');
  return new RegExp(`(?:${escape(pathToFileURL(path).href)}|${parts})`, WINDOWS ? 'gi' : 'g');
}

function pathsOf(box) {
  const node = [join(box.shared.bin, WINDOWS ? 'node.exe' : 'node'), realpathSync.native(process.execPath), process.execPath];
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
  'door-port': [/(?<=127\.0\.0\.1:|"HostPort": ?")\d{4,5}/g],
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

// Every way phaseproof makes a hash out of a file: the whole file, one line of a log, the value written compactly,
// the hook entry an install recorded, and the id of a report.
function hashesOf(text) {
  const value = parsed(text);
  const whole = value === null ? [] : [JSON.stringify(value)];
  const groups = Object.values(value?.hosts ?? {}).flatMap((h) => h.files.flatMap((f) => (f.groups ? [sorted(f.groups)] : [])));
  const full = [text, ...text.split('\n').filter(Boolean), ...whole, ...groups].map(sha256);
  const report = Array.isArray(value?.runs) && value.phase ? [sha256(JSON.stringify([value.runs, value.phase])).slice(0, 16)] : [];
  return [...full, ...report];
}

const ISO = /\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?Z| \d\d:\d\d UTC)/g;
const MTIME = /(?<="mtime": ?)\d{13}(?:\.\d+)?/g;

export function makeMasker(box, allowed, since) {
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
  const all = pathsOf(box).map(([name, path]) => [name, pathPattern(path)]);
  const paths = all.filter(([name]) => allowed.includes(name));
  // A hash is hidden only when what it was made from holds a value that differs between runs.
  const derived = new Set();
  const differs = (text) =>
    all.some(([, pattern]) => text.search(pattern) !== -1) ||
    (text.match(ISO) ?? []).some((found) => current(Date.parse(found.replace(' UTC', 'Z').replace(' ', 'T')))) ||
    NUMBERED['run-id'].some((pattern) => text.search(pattern) !== -1);
  const learn = (files) => {
    for (const { text } of files.values()) if (text !== null && differs(text)) for (const hash of hashesOf(text)) derived.add(hash);
  };

  // On Windows the separators that follow a hidden folder are turned around, and nowhere else.
  const tidy = (text) =>
    WINDOWS ? text.replace(/(<(?:plugin|project|temp)>)((?:(?:\\{1,4}|\/)[\w.@-]+)+)/g, (_, mask, rest) => `${mask}${rest.replace(/\\+/g, '/')}`).replace(/\.phaseproof(?:\\{1,4}[\w.-]+)+/g, (rel) => rel.replace(/\\+/g, '/')) : text;

  const mask = (input) => {
    const replaced = paths.reduce((text, [name, pattern]) => text.replace(pattern, () => note(name, `<${name}>`)), input);
    const timed = allowed.includes('time')
      ? replaced
          .replace(ISO, (found) => (current(Date.parse(found.replace(' UTC', 'Z').replace(' ', 'T'))) ? note('time', '<time>') : found))
          .replace(MTIME, (found) => (current(Number(found)) ? note('time', '<time>') : found))
      : replaced;
    const lasted = allowed.includes('duration') ? DURATIONS.reduce((text, pattern) => text.replace(pattern, () => note('duration', '<duration>')), timed) : timed;
    const counted = Object.entries(NUMBERED)
      .filter(([name]) => allowed.includes(name))
      .reduce((text, [name, patterns]) => patterns.reduce((now, pattern) => now.replace(pattern, (found) => numbered(name, found)), text), lasted);
    const version = allowed.includes('node-version') ? counted.replaceAll(`Node ${process.versions.node}`, () => `Node ${note('node-version', '<node-version>')}`) : counted;
    const hashed = allowed.includes('derived-hash') ? version.replace(HASH, (found) => (derived.has(found) ? numbered('derived-hash', found) : found)) : version;
    return tidy(hashed);
  };
  // For putting files in an order that does not depend on the values being hidden.
  const sortKey = (path) => Object.values(NUMBERED).flat().reduce((text, pattern) => text.replace(pattern, '*'), path);
  return { mask, sortKey, learn, used };
}
