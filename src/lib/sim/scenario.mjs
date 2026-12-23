import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOCK_ACTIONS, SERVICE_ACTIONS } from './faults.mjs';

export const SCENARIOS = 'sim/scenarios';
export const LIMITS = { steps: 40, cleanup: 10, within: 300, argv: 30, text: 2000, says: 200, manual: 30, entries: 30, files: 50, bytes: 128 * 1024, timeout: 120 };
const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
const OUT = /^[A-Za-z][A-Za-z0-9_]{0,30}$/;
// {{name.field}} is a reference only when what is between the braces looks like one; anything else (Erlang tuples, JSON) is plain text.
export const REF = /^[a-z][a-z0-9-]{0,40}(\.[A-Za-z0-9_-]+)*$/;
const PATH = /^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+){0,7}$/;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];
export const STEP_KINDS = {
  request: { need: ['method', 'path'], may: ['door', 'headers', 'body', 'expect'] },
  run: { need: ['service', 'argv'], may: ['expect'] },
  send: { need: ['service', 'topic', 'message'], may: [] },
  receive: { need: ['service', 'topic', 'within'], may: ['match'] },
  called: { need: ['api', 'method', 'path', 'count'], may: ['body', 'status'] },
  fault: { need: ['action'], may: ['service', 'api', 'method', 'path', 'ms', 'status', 'json'] },
  realtime: { need: ['path', 'send', 'match', 'within'], may: ['door'] },
  browser: { need: ['test'], may: ['viewport'] },
  wait: { need: ['within', 'poll'], may: ['every'] },
};
export const SCENARIO_KEYS = ['title', 'why', 'manual', 'steps', 'cleanup'];
const TEST_FILE = /^[a-z0-9][a-z0-9._-]{0,60}\.spec\.mjs$/;
export const BROWSER_TIMEOUT = 600;
const POLLABLE = ['request', 'run', 'called'];
const SLEEPS = ['sleep', 'delay', 'pause'];
const FIXED = ['seconds', 'ms', 'duration', 'for', 'sleep'];
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = LIMITS.text) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export class ScenarioError extends Error {}

// Every message is a fixed sentence plus the key it is about. Nothing from the file is repeated back.
function tokens(value, found = []) {
  if (typeof value === 'string') {
    let end = -2;
    for (let at = value.indexOf('{{'); at !== -1; at = value.indexOf('{{', at + 2)) {
      if (end < at + 2) end = value.indexOf('}}', at + 2);
      if (end === -1) break;
      const token = value.slice(at + 2, end).trim();
      if (token.length <= 100 && REF.test(token)) found.push(token);
    }
  } else if (Array.isArray(value)) for (const v of value) tokens(v, found);
  else if (plain(value)) for (const v of Object.values(value)) tokens(v, found);
  return found;
}

export const refName = (token) => token.split('.')[0];

function checkExpect(bad, at, kind, expect) {
  if (expect === undefined) return;
  const known = kind === 'run' ? ['exit', 'output'] : ['status', 'json', 'headers'];
  if (!plain(expect) || Object.keys(expect).some((k) => !known.includes(k))) return bad(at, 'expect', `must be an object with only ${known.join(', ')}`);
  if (expect.exit !== undefined && !whole(expect.exit, 0, 255)) bad(at, 'expect.exit', 'must be a whole number from 0 to 255');
  if (expect.status !== undefined && !(Array.isArray(expect.status) ? expect.status.length > 0 && expect.status.every((s) => whole(s, 100, 599)) : whole(expect.status, 100, 599))) bad(at, 'expect.status', 'must be a status code or a list of them');
  if (expect.output !== undefined && !(plain(expect.output) && Object.keys(expect.output).join() === 'contains' && text(expect.output.contains))) bad(at, 'expect.output', 'must be {"contains": text}');
  for (const key of ['json', 'headers']) {
    if (expect[key] === undefined) continue;
    const entries = plain(expect[key]) ? Object.entries(expect[key]) : null;
    if (!entries || !entries.length || entries.length > LIMITS.entries) bad(at, `expect.${key}`, `must list 1 to ${LIMITS.entries} entries`);
    else if (key === 'json' && entries.some(([k]) => !PATH.test(k))) bad(at, 'expect.json', 'names a field that is not a plain dotted path');
    else if (key === 'headers' && entries.some(([k, v]) => !/^[a-z][a-z0-9-]*$/.test(k) || typeof v !== 'string')) bad(at, 'expect.headers', 'needs lower-case header names with text values');
  }
}

function checkCapture(bad, at, capture, names) {
  if (capture === undefined) return;
  const pick = plain(capture) ? capture.pick : null;
  if (!plain(capture) || !text(capture.name, 41) || !NAME.test(capture.name)) return bad(at, 'capture.name', 'must be a short lower-case name');
  if (names.has(capture.name)) bad(at, 'capture.name', 'is used by an earlier capture in this scenario');
  names.add(capture.name);
  const entries = plain(pick) ? Object.entries(pick) : [];
  if (!entries.length || entries.length > LIMITS.entries) return bad(at, 'capture.pick', `must name 1 to ${LIMITS.entries} fields to keep: capture what you compare, never the whole answer`);
  for (const [out, spec] of entries) {
    const path = plain(spec) ? spec.path : spec;
    if (!OUT.test(out) || !PATH.test(String(path)) || (plain(spec) && (Object.keys(spec).sort().join() !== 'format,path' || spec.format !== 'cents'))) bad(at, 'capture.pick', 'each entry is a field name and a dotted path, or {"path", "format": "cents"}');
  }
}

function checkFault(bad, at, step) {
  const forService = SERVICE_ACTIONS.includes(step.action);
  if (!forService && !MOCK_ACTIONS.includes(step.action)) return bad(at, 'action', `must be one of ${[...SERVICE_ACTIONS, ...MOCK_ACTIONS].join(', ')}`);
  const allowed = forService ? ['service'] : step.action === 'restore' ? ['api'] : ['api', 'method', 'path', ...{ slow: ['ms', 'status', 'json'], error: ['status'], drop: [] }[step.action]];
  for (const key of ['service', 'api', 'method', 'path', 'ms', 'status', 'json']) if (step[key] !== undefined && !allowed.includes(key)) bad(at, key, `is not used by ${step.action}`);
  for (const key of allowed.filter((k) => !['method', 'json', ...(step.action === 'slow' ? ['status'] : [])].includes(k))) if (step[key] === undefined) bad(at, key, 'is missing');
  if (step.ms !== undefined && !whole(step.ms, 1, 60000)) bad(at, 'ms', 'must be a whole number of milliseconds from 1 to 60000');
  if (step.action === 'error' && step.status !== undefined && !whole(step.status, 400, 599)) bad(at, 'status', 'must be an error status from 400 to 599');
  if (step.action === 'slow' && step.status !== undefined && !whole(step.status, 100, 599)) bad(at, 'status', 'must be a status code');
  if (step.json !== undefined && !plain(step.json)) bad(at, 'json', 'must be one JSON object');
}

function checkStep(bad, at, step, ctx, { poll = false } = {}) {
  if (!plain(step)) return bad(at, 'step', 'must be an object');
  const kind = step.kind;
  if (SLEEPS.includes(kind)) return bad(at, 'kind', 'a fixed sleep is not allowed: use a wait step with a condition and a limit');
  const spec = STEP_KINDS[kind];
  if (!spec || (poll && !POLLABLE.includes(kind))) return bad(at, 'kind', `must be one of ${poll ? POLLABLE.join(', ') : Object.keys(STEP_KINDS).join(', ')}`);
  if (kind === 'wait' && FIXED.some((k) => k in step)) return bad(at, 'kind', 'a fixed sleep is not allowed: use a wait step with a condition and a limit');
  const allowed = ['kind', ...spec.need, ...spec.may, ...(poll ? [] : ['says', 'capture', 'timeout'])];
  if (Object.keys(step).some((k) => !allowed.includes(k))) bad(at, 'keys', 'a key that is not part of this kind of step');
  for (const key of spec.need) if (step[key] === undefined) bad(at, key, 'is missing');
  if (!poll && !text(step.says, LIMITS.says)) bad(at, 'says', 'needs one plain sentence a tester can read');
  const maxTimeout = kind === 'browser' ? BROWSER_TIMEOUT : LIMITS.timeout;
  if (step.timeout !== undefined && !whole(step.timeout, 1, maxTimeout)) bad(at, 'timeout', `must be a whole number of seconds from 1 to ${maxTimeout}`);
  if (step.method !== undefined && !METHODS.includes(step.method)) bad(at, 'method', `must be one of ${METHODS.join(', ')}`);
  if (step.path !== undefined && !(text(step.path, 500) && step.path.startsWith('/') && !step.path.startsWith('//') && ![...step.path].some((c) => c <= ' ' || c === '#' || c === '\\'))) bad(at, 'path', 'must start with one "/" and hold no spaces, "#" or backslashes');
  if (step.within !== undefined && !whole(step.within, 1, LIMITS.within)) bad(at, 'within', `must be a whole number of seconds from 1 to ${LIMITS.within}`);
  if (step.every !== undefined && !whole(step.every, 1, 30)) bad(at, 'every', 'must be a whole number of seconds from 1 to 30');
  if (step.count !== undefined && !whole(step.count, 0, 10000)) bad(at, 'count', 'must be a whole number');
  if (step.topic !== undefined && !(typeof step.topic === 'string' && /^[A-Za-z0-9._][A-Za-z0-9._-]{0,248}$/.test(step.topic) && step.topic !== '.' && step.topic !== '..')) bad(at, 'topic', 'must be a plain Kafka topic name: letters, digits, ".", "_" and "-", 1 to 249 characters, not starting with "-"');
  if (step.door !== undefined && !Object.hasOwn(ctx.door, step.door)) bad(at, 'door', 'must be a service listed under door in sim.json');
  if (step.api !== undefined && !Object.hasOwn(ctx.mocks, step.api)) bad(at, 'api', 'must be an API listed under mocks in sim.json');
  const later = kind === 'fault' && typeof step.service === 'string' && /^\{\{[^{}]{1,100}\}\}$/.test(step.service);
  if (step.service !== undefined && !later && !(typeof step.service === 'string' && Object.hasOwn(ctx.services, step.service))) bad(at, 'service', 'must be a service of this simulation, listed in sim.json: a step never runs on the host or in another project');
  if (kind === 'request' && step.headers !== undefined && !(plain(step.headers) && Object.keys(step.headers).length <= 20 && Object.values(step.headers).every((v) => typeof v === 'string'))) bad(at, 'headers', 'must be an object of up to 20 text values');
  if (kind === 'run') {
    const argv = step.argv;
    if (!Array.isArray(argv) || !argv.length || argv.length > LIMITS.argv || !argv.every((a) => typeof a === 'string' && a.length <= LIMITS.text)) bad(at, 'argv', `must be a list of 1 to ${LIMITS.argv} text arguments`);
    else if (argv[0].startsWith('-') || argv[0] === '') bad(at, 'argv', 'must start with the name of a tool, not an option');
    else if (argv.some((a) => a.split(/[^A-Za-z0-9_]+/).includes('sleep'))) bad(at, 'argv', 'a fixed sleep is not allowed: use a wait step with a condition and a limit');
  }
  if (kind === 'realtime' && !(typeof step.send === 'string' ? step.send.length <= LIMITS.text : plain(step.send))) bad(at, 'send', 'must be text or one JSON object');
  if (kind === 'realtime' && plain(step.match) && !Object.keys(step.match).length) bad(at, 'match', 'must name at least one field of the message to wait for');
  if (kind === 'browser') {
    if (!(typeof step.test === 'string' && TEST_FILE.test(step.test))) bad(at, 'test', 'must be the name of one file in sim/browser/ ending in .spec.mjs, with no folder');
    if (!ctx.browser) bad(at, 'kind', 'needs a "browser" section in sim.json: the Playwright version, the app address and the sizes');
    else if (step.viewport !== undefined && !Object.hasOwn(ctx.browser.viewports ?? { desktop: 1 }, step.viewport)) bad(at, 'viewport', 'must be one of the sizes listed under browser.viewports in sim.json');
  }
  if (kind === 'send' && !(typeof step.message === 'string' ? step.message.length <= LIMITS.text : plain(step.message))) bad(at, 'message', 'must be text or one JSON object');
  for (const key of ['match', 'body']) if (kind !== 'request' && step[key] !== undefined && !(plain(step[key]) && Object.keys(step[key]).length <= LIMITS.entries && Object.keys(step[key]).every((k) => PATH.test(k)))) bad(at, key, 'must be an object of dotted field paths');
  checkExpect(bad, at, kind, step.expect);
  if (kind === 'called' && step.status !== undefined && !whole(step.status, 100, 599)) bad(at, 'status', 'must be a status code');
  if (kind === 'fault') checkFault(bad, at, step);
  if (kind === 'wait') {
    if (!(plain(step.poll) && POLLABLE.includes(step.poll.kind))) bad(at, 'poll', `must be a ${POLLABLE.join(', ')} step to repeat until it holds`);
    else checkStep(bad, `${at} poll`, step.poll, ctx, { poll: true });
    if (plain(step.poll) && step.poll.expect === undefined && step.poll.kind !== 'called') bad(at, 'poll', 'needs an expect, the condition to wait for');
  }
  for (const token of tokens(step)) {
    if (!ctx.caps.has(refName(token))) bad(at, 'capture', 'a {{reference}} names a capture that no earlier step makes');
  }
}

// ctx: the manifest's door, mocks and services. Returns [{at, key, message}].
export function checkScenario(sc, ctx) {
  const problems = [];
  const bad = (at, key, message) => problems.push({ at, key, message });
  if (!plain(sc)) return [{ at: 'file', key: 'scenario', message: 'must hold one JSON object' }];
  if (Object.keys(sc).some((k) => !SCENARIO_KEYS.includes(k))) bad('file', 'keys', 'a key that is not part of a scenario');
  if (!text(sc.title, 120)) bad('file', 'title', 'is missing');
  if (!text(sc.why, 400)) bad('file', 'why', 'is missing: one line on why this scenario matters');
  if (!Array.isArray(sc.manual) || !sc.manual.length || sc.manual.length > LIMITS.manual || !sc.manual.every((m) => text(m, 300))) bad('file', 'manual', 'is missing: the steps a person follows to check this by hand, in plain words');
  const steps = Array.isArray(sc.steps) ? sc.steps : [];
  if (!steps.length || steps.length > LIMITS.steps) bad('file', 'steps', `needs 1 to ${LIMITS.steps} steps`);
  const cleanup = sc.cleanup === undefined ? [] : sc.cleanup;
  if (!Array.isArray(cleanup) || cleanup.length > LIMITS.cleanup) bad('file', 'cleanup', `must be a list of at most ${LIMITS.cleanup} steps`);
  const names = new Set();
  const seen = { ...ctx, caps: names };
  [...steps, ...(Array.isArray(cleanup) ? cleanup : [])].forEach((step, i) => {
    const at = i < steps.length ? `step ${i + 1}` : `cleanup ${i - steps.length + 1}`;
    checkStep(bad, at, step, seen);
    if (plain(step)) checkCapture(bad, at, step.capture, names);
  });
  return problems;
}

export const formatScenarioProblems = (file, problems) => problems.map((p) => `${file}: ${p.at}: ${p.key}: ${p.message}`).join('\n');

// Reads every file in sim/scenarios, strictly. Throws ScenarioError with all the problems.
export function loadScenarios(root, manifest) {
  const ctx = { door: manifest.door ?? {}, mocks: manifest.mocks ?? {}, services: manifest.services ?? {}, browser: manifest.browser };
  let names = [];
  try {
    names = readdirSync(join(root, SCENARIOS)).filter((n) => n.endsWith('.json')).sort();
  } catch {
    // no folder: the caller says what is missing
  }
  if (names.length > LIMITS.files) throw new ScenarioError(`${SCENARIOS}: files: more than ${LIMITS.files} scenarios`);
  const lines = [];
  const found = [];
  for (const file of names) {
    const rel = `${SCENARIOS}/${file}`;
    const name = file.slice(0, -5);
    try {
      const st = lstatSync(join(root, rel));
      if (!st.isFile() || st.size > LIMITS.bytes) throw new ScenarioError(`${rel}: file: must be a plain file of at most ${LIMITS.bytes / 1024} KB`);
      if (!NAME.test(name)) throw new ScenarioError(`${rel}: file: the name must be lower-case letters, digits and "-"`);
      let sc;
      try {
        sc = JSON.parse(readFileSync(join(root, rel), 'utf8'));
      } catch (e) {
        throw new ScenarioError(`${rel}: file: ${e instanceof RangeError ? 'is nested too deeply' : 'is not valid JSON'}`);
      }
      const problems = checkScenario(sc, ctx);
      if (problems.length) throw new ScenarioError(formatScenarioProblems(rel, problems));
      found.push({ name, file: rel, scenario: sc });
    } catch (e) {
      if (e instanceof ScenarioError) lines.push(e.message);
      else lines.push(`${rel}: file: ${e instanceof RangeError ? 'is nested too deeply' : 'cannot be read'}`);
    }
  }
  if (lines.length) throw new ScenarioError(lines.join('\n'));
  return found;
}

// Noise rules name one scenario, one capture and one field. The cross-check needs the scenarios, so it runs where both are read.
export function checkNoiseAgainst(manifest, scenarios) {
  const hidden = new Map();
  const lines = [];
  for (const [i, rule] of (manifest.noise ?? []).entries()) {
    const sc = scenarios.find((s) => s.name === rule.scenario);
    const step = sc && [...sc.scenario.steps, ...(sc.scenario.cleanup ?? [])].find((s) => s.capture?.name === rule.capture);
    if (!step) lines.push(`sim/sim.json: noise.${i}.capture: names a capture that no scenario makes`);
    else if (!Object.hasOwn(step.capture.pick, rule.field)) lines.push(`sim/sim.json: noise.${i}.field: is not one of the fields that capture keeps`);
    else if (rule.rule === 'ignore') {
      const key = `${rule.scenario}/${rule.capture}`;
      hidden.set(key, { pick: Object.keys(step.capture.pick), fields: [...(hidden.get(key)?.fields ?? []), rule.field] });
    }
  }
  for (const [key, { pick, fields }] of hidden) if (pick.every((f) => fields.includes(f))) lines.push(`sim/sim.json: noise: the rules for ${key} ignore every field it keeps, which hides the whole capture`);
  return lines;
}
