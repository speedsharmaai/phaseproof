import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { dockerSync } from './docker.mjs';
import { renderedArgs } from './compose.mjs';
import { SimRefusal } from './run.mjs';
import { loadManifest } from './manifest.mjs';
import { getPath, scrub } from './steps.mjs';
import { MAX_DEPTH } from './mocks.mjs';
import { ppPath, readJson, sha256 } from '../project.mjs';

const MAX_BODY = 64 * 1024;
const MAX_SHOWN = 10;
const ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;
const IN_PATH = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24,}/gi;
const order = (a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
const show = (v) => (typeof v === 'string' ? JSON.stringify(v) : String(JSON.stringify(v))).slice(0, 40);

export function normalise(value, rule) {
  if (rule?.rule === 'any-id') return typeof value === 'string' && ID.test(value) ? '<id>' : value;
  if (rule?.rule === 'sort' && Array.isArray(value)) return [...value].sort((a, b) => order(rule.by ? getPath(a, rule.by) : a, rule.by ? getPath(b, rule.by) : b));
  return value;
}

// How deep a body nests, counted over its text so nothing recurses; a body deeper than MAX_DEPTH, or bigger than MAX_BODY, is not kept.
function depthOf(text) {
  let depth = 0;
  let deepest = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') deepest = Math.max(deepest, ++depth);
    else if (c === '}' || c === ']') depth--;
  }
  return deepest;
}

const parse = (text) => {
  if (typeof text !== 'string' || !text || text.length > MAX_BODY || depthOf(text) > MAX_DEPTH) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// One call the mock answered: method, path without its query, status and the two JSON bodies. Headers, cookies and addresses are never read.
export const keptCall = (q) => ({ at: q.request?.loggedDate ?? 0, method: q.request?.method ?? '?', path: String(q.request?.url ?? '?').split('?')[0], status: q.response?.status ?? null, ...(q.response?.fault ? { fault: q.response.fault } : {}), request: parse(q.request?.body), response: parse(q.response?.body) });

// After a scenario: what each mock answered, kept under the run's cache and hashed into its record. Returns {api: {hash, n} | {error}}.
export function keepCalls(ctx, scenario) {
  const out = {};
  for (const [api, mock] of Object.entries(ctx.manifest.mocks ?? {})) {
    const r = dockerSync(ctx.root, renderedArgs(ctx.root, ctx.file, 'exec', '-T', mock.service, 'curl', '-s', `http://localhost:${mock.port}/__admin/requests`));
    let list;
    try {
      list = JSON.parse(r.stdout).requests ?? [];
    } catch {
      out[api] = { error: 'the mock did not return its request journal' };
      continue;
    }
    const calls = scrub(list.map(keptCall).sort((a, b) => a.at - b.at).map(({ at, ...rest }) => rest), ctx.secrets);
    const text = `${JSON.stringify(calls)}\n`;
    mkdirSync(join(ctx.dir, scenario), { recursive: true });
    writeFileSync(join(ctx.dir, scenario, `calls-${api}.json`), text);
    out[api] = { hash: sha256(text), n: calls.length };
  }
  return out;
}

function leaves(value, rules, at = '', rule = null, out = new Map(), depth = 0) {
  if (depth > 20) return out;
  const v = normalise(value, rule);
  if (Array.isArray(v)) v.forEach((item, i) => leaves(item, rules, `${at}.${i}`, null, out, depth + 1));
  else if (v !== null && typeof v === 'object') {
    for (const [k, item] of Object.entries(v)) {
      const rule = at === '' ? rules.get(k) : null;
      if (rule?.rule !== 'ignore') leaves(item, rules, at ? `${at}.${k}` : k, rule, out, depth + 1);
    }
  } else out.set(at, v);
  return out;
}

// The same noise rules as compare. A rule whose capture is the API's name, in its own scenario, applies to that field of the answer's body, at the top level only: ignore drops it, any-id and sort tidy its value.
export function differences(mock, real, rules) {
  const found = [];
  if ((mock.fault ? `fault ${mock.fault}` : mock.status) !== (real.fault ? `fault ${real.fault}` : real.status)) found.push(`status mock ${mock.fault ?? mock.status}, real ${real.fault ?? real.status}`);
  const [a, b] = [mock.response, real.response].map((body) => leaves(body, rules));
  for (const [path, v] of a) {
    if (!b.has(path)) found.push(`${path} is only in the mock`);
    else if (!isDeepStrictEqual(v, b.get(path))) found.push(`${path}: mock ${show(v)}, real ${show(b.get(path))}`);
  }
  for (const path of b.keys()) if (!a.has(path)) found.push(`${path} is only in the real API`);
  return found;
}

const keyOf = (c) => `${String(c.method).toUpperCase()} ${c.path.replace(IN_PATH, '<id>')}`;
const group = (calls) => {
  const by = new Map();
  for (const c of calls) {
    const key = keyOf(c);
    if (by.has(key)) by.get(key).push(c);
    else by.set(key, [c]);
  }
  return by;
};

// Pairs each call of the sealed run with the same call (method, path with ids left out, n-th time) of the online run. One line each.
export function driftLines(scenario, api, sealed, online, noise) {
  const rules = new Map(noise.filter((r) => r.scenario === scenario && r.capture === api).map((r) => [r.field, r]));
  const [a, b] = [group(sealed), group(online)];
  const lines = [];
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const [mine, theirs] = [a.get(key) ?? [], b.get(key) ?? []];
    for (let i = 0; i < Math.max(mine.length, theirs.length); i++) {
      const label = `${scenario}  ${api}  ${key}`;
      if (!theirs[i]) lines.push({ same: false, text: `${label}: differs: the sealed run made this call and the online run did not` });
      else if (!mine[i]) lines.push({ same: false, text: `${label}: differs: the online run made this call and the sealed run did not` });
      else {
        const found = differences(mine[i], theirs[i], rules);
        lines.push({ same: !found.length, text: `${label}: ${found.length ? `differs: ${found.slice(0, MAX_SHOWN).join('; ')}${found.length > MAX_SHOWN ? ` (and ${found.length - MAX_SHOWN} more)` : ''}` : 'same'}` });
      }
    }
  }
  return lines;
}

const runsDir = (root) => ppPath(root, 'runs', 'sim');
function lastRun(root, online) {
  let names = [];
  try {
    names = readdirSync(runsDir(root)).filter((n) => n.endsWith('.json') && !n.startsWith('compare-'));
  } catch {
    // no runs yet: the caller says which one is missing
  }
  const all = names.map((n) => readJson(join(runsDir(root), n), null)).filter((r) => r && r.run && Array.isArray(r.scenarios) && Boolean(r.online) === online && r.scenarios.some((s) => s.calls));
  return all.filter((r) => online || r.seal?.end?.sealed === true).sort((x, y) => String(x.at).localeCompare(String(y.at))).at(-1) ?? null;
}

function keptFor(root, run, scenario, api, calls) {
  let text;
  try {
    text = readFileSync(join(ppPath(root, 'cache', 'sim'), run.run, scenario, `calls-${api}.json`), 'utf8');
  } catch {
    throw new SimRefusal(`what the ${api} mock answered in ${scenario} is missing from .phaseproof/cache/sim/ for run ${run.run}. Run it again`);
  }
  if (sha256(text) !== calls.hash) throw new SimRefusal(`what the ${api} mock answered in ${scenario} does not match the hash in the record of run ${run.run}, so it was changed after the run. Run it again`);
  return JSON.parse(text);
}

export function simDrift(root, args, out) {
  if (args.length) throw new SimRefusal('usage: phaseproof sim drift');
  const manifest = loadManifest(root);
  const sealed = lastRun(root, false);
  const online = lastRun(root, true);
  if (!sealed) throw new SimRefusal('no sealed run with a mocked API is recorded. Run phaseproof sim run first');
  if (!online) throw new SimRefusal('no online run is recorded. The owner types phaseproof sim run --online [scenario...] in a terminal, with the same scenarios, then this again');
  const lines = [];
  const missing = [];
  for (const scenario of online.scenarios.filter((s) => s.calls)) {
    const twin = sealed.scenarios.find((s) => s.name === scenario.name);
    if (!twin?.calls) {
      missing.push(scenario.name);
      continue;
    }
    for (const [api, calls] of Object.entries(scenario.calls)) {
      if (calls.error || !twin.calls[api] || twin.calls[api].error) lines.push({ same: false, text: `${scenario.name}  ${api}: not compared: ${calls.error ?? twin.calls[api]?.error ?? 'the sealed run has no record of this mock'}` });
      else for (const line of driftLines(scenario.name, api, keptFor(root, sealed, scenario.name, api, twin.calls[api]), keptFor(root, online, scenario.name, api, calls), manifest.noise ?? [])) lines.push(line);
    }
  }
  out(`drift: sealed run ${sealed.run} against online run ${online.run}`);
  if (sealed.commit !== online.commit || sealed.sim?.after !== online.sim?.after) out(`note: the two runs are not of the same code: the sealed run was at commit ${String(sealed.commit).slice(0, 12)} with sim/ ${String(sealed.sim?.after).slice(0, 8)}, the online run at commit ${String(online.commit).slice(0, 12)} with sim/ ${String(online.sim?.after).slice(0, 8)}. A difference may come from that and not from the API`);
  for (const l of lines) out(`  ${l.text}`);
  if (missing.length) out(`not compared (the last sealed run did not run them): ${missing.join(', ')}`);
  const bad = lines.filter((l) => !l.same).length;
  out(`${lines.length} call${lines.length === 1 ? '' : 's'} compared, ${bad} differ. Nothing was changed: if the real API is right, update the mock in sim/ and the owner approves again.`);
}
