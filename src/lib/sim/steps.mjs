import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { dockerRun } from './docker.mjs';
import { renderedArgs } from './compose.mjs';
import { FaultError, createFaults } from './faults.mjs';
import { abortSignal, interrupted, settle, track } from './signals.mjs';
import { redact } from './mocks.mjs';
import { REF } from './scenario.mjs';
import { BrowserFail, runBrowser } from './browser.mjs';
import { sha256 } from '../project.mjs';

const MAX_BODY = 256 * 1024;
const ABORT_WAIT_MS = 300;
// A timer can fire a moment before the clock reaches its time. An attempt that ends this close to the limit has reached it.
const TIMER_SLACK_MS = 50;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class StepFail extends Error {
  constructor(why, detail) {
    super(detail);
    this.why = why;
  }
}

const own = (o, k) => o !== null && typeof o === 'object' && Object.hasOwn(o, k);
export function getPath(value, path) {
  let at = value;
  for (const part of String(path).split('.')) {
    if (!own(at, part)) return undefined;
    at = at[part];
  }
  return at;
}

function lookup(caps, token) {
  const [name, ...rest] = token.split('.');
  if (!own(caps, name)) throw new StepFail('reference', `{{${token}}} names a capture that was not made`);
  if (!rest.length) return caps[name];
  const found = getPath(caps[name], rest.join('.'));
  if (found === undefined) throw new StepFail('reference', `{{${token}}} has no value: that capture did not keep this field`);
  return found;
}

// Replaces {{name.field}} with what an earlier step captured. A string that is only a reference keeps the value's type.
export function fill(value, caps) {
  if (typeof value === 'string') {
    let out = '';
    let from = 0;
    let end = -2;
    for (let at = value.indexOf('{{'); at !== -1; at = value.indexOf('{{', from)) {
      if (end < at + 2) end = value.indexOf('}}', at + 2);
      if (end === -1) break;
      const token = value.slice(at + 2, end).trim();
      if (token.length > 100 || !REF.test(token)) {
        out += value.slice(from, at + 2);
        from = at + 2;
        continue;
      }
      const found = lookup(caps, token);
      if (at === 0 && end + 2 === value.length) return found;
      out += value.slice(from, at) + String(found);
      from = end + 2;
    }
    return out + value.slice(from);
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, caps));
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, caps)]));
  return value;
}

const subset = (value, want, caps, what) => {
  for (const [path, expected] of Object.entries(want ?? {})) {
    const got = getPath(value, path);
    if (!isDeepStrictEqual(got, fill(expected, caps))) throw new StepFail('field', `${what} ${path} is not what the scenario expects${got === undefined ? ' (it is missing)' : ''}`);
  }
};

function doorTarget(ctx, step, caps) {
  const port = ctx.door[step.door ?? Object.keys(ctx.door)[0]];
  const path = fill(step.path, caps);
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || [...path].some((c) => c <= ' ' || c === '#' || c === '\\')) throw new StepFail('path', 'the path after filling in the captures is not a plain path');
  if (!port) throw new StepFail('door', 'the simulation has no door port for this request');
  return { port, path };
}

async function request(ctx, step, caps) {
  const { port, path } = doorTarget(ctx, step, caps);
  const headers = Object.fromEntries(Object.entries(fill(step.headers ?? {}, caps)).map(([k, v]) => [k.toLowerCase(), v]));
  const body = step.body === undefined ? undefined : JSON.stringify(fill(step.body, caps));
  if (body !== undefined) headers['content-type'] ??= 'application/json';
  // A docker call between two steps blocks this process, so a kept connection the app has closed since would be used again and fail the step.
  headers.connection ??= 'close';
  let res;
  let raw = '';
  // One controller of our own, held for the whole call: AbortSignal.timeout and AbortSignal.any are held weakly on Node 20 and can lose the abort.
  const control = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    control.abort();
  }, (step.timeout ?? 30) * 1000);
  const stop = () => control.abort();
  abortSignal().addEventListener('abort', stop, { once: true });
  try {
    // Tracked and stopped by the registry on a signal, so the cleanup waits for it. After an abort it is waited for only a moment.
    const work = track((async () => {
      res = await fetch(`http://127.0.0.1:${port}${path}`, { method: step.method, headers, body, redirect: 'manual', signal: control.signal });
      const chunks = [];
      let size = 0;
      for await (const chunk of res.body ?? []) {
        size += chunk.length;
        if (size > MAX_BODY) throw new StepFail('too-large', `the answer is larger than ${MAX_BODY / 1024} KB`);
        chunks.push(chunk);
      }
      raw = Buffer.concat(chunks).toString('utf8');
    })());
    work.catch(() => {});
    const giveUp = new Promise((_, reject) => control.signal.addEventListener('abort', () => setTimeout(() => reject(new Error('aborted')), ABORT_WAIT_MS), { once: true }));
    await Promise.race([work, giveUp]);
  } catch (e) {
    if (e instanceof StepFail) throw e;
    throw new StepFail(timedOut ? 'timeout' : 'unreachable', `the request did not complete (${e?.cause?.code ?? e?.name ?? 'error'})`);
  } finally {
    clearTimeout(timer);
    abortSignal().removeEventListener('abort', stop);
  }
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    json = undefined;
  }
  const seen = { status: res.status, headers: Object.fromEntries(['content-type', ...Object.keys(step.expect?.headers ?? {})].map((h) => [h, res.headers.get(h)])), ...(json !== undefined ? { json } : { text: cutTo(ctx, raw, 2000) }) };
  const want = step.expect ?? {};
  const statuses = [].concat(want.status ?? []);
  if (statuses.length && !statuses.includes(res.status)) throw new StepFail('status', `expected status ${statuses.join(' or ')}, got ${res.status}`);
  subset(seen, Object.fromEntries(Object.entries(want.json ?? {}).map(([k, v]) => [`json.${k}`, v])), caps, 'field');
  for (const [name, part] of Object.entries(want.headers ?? {})) if (!String(seen.headers[name] ?? '').includes(fill(part, caps))) throw new StepFail('header', `header ${name} does not hold the expected text`);
  return seen;
}

// Secrets are hidden before a text is cut: half a secret is not recognised later.
export const cutTo = (ctx, text, max) => (text.length > max ? (ctx.hide?.(text) ?? text).slice(0, max) : text);
const lastLine = (ctx, error, max = 200) => {
  const line = error.trim().split('\n').pop();
  return line.length > max ? cutTo(ctx, (ctx.hide?.(error) ?? error).trim().split('\n').pop(), max) : line;
};

async function exec(ctx, service, argv, { seconds = 60, max = MAX_BODY } = {}) {
  const r = await dockerRun(ctx.root, renderedArgs(ctx.root, ctx.file, 'exec', '-T', service, ...argv), { timeout: seconds * 1000, maxBytes: max });
  if (r.cut) throw new StepFail(r.cut, r.cut === 'timeout' ? `the command did not finish in ${seconds} seconds` : `the command printed more than ${max / 1024} KB`);
  if (r.status === 127 || r.status === 126 || /executable file not found|no such file or directory: unknown/i.test(r.stderr)) throw new StepFail('no-tool', `${argv[0]} is not in the ${service} image, or cannot run there`);
  return { exit: r.status, output: r.stdout, error: r.stderr };
}

async function run(ctx, step, caps) {
  const argv = fill(step.argv, caps);
  const r = await exec(ctx, step.service, argv, { seconds: step.timeout });
  const want = step.expect ?? {};
  const seen = { exit: r.exit, output: r.output.slice(0, MAX_BODY) };
  if (r.exit !== (want.exit ?? 0)) throw new StepFail('exit', `expected exit code ${want.exit ?? 0}, got ${r.exit}${r.error ? `: ${lastLine(ctx, r.error)}` : ''}`);
  if (want.output && !r.output.includes(fill(want.output.contains, caps))) throw new StepFail('output', 'the output does not hold the expected text');
  return seen;
}

const jsonLines = (text) => text.split('\n').flatMap((l) => {
  try {
    return l.trim() ? [JSON.parse(l)] : [];
  } catch {
    return [];
  }
});

async function send(ctx, step, caps) {
  const message = fill(step.message, caps);
  const text = typeof message === 'string' ? message : JSON.stringify(message);
  const r = await exec(ctx, step.service, ['sh', '-c', 'printf "%s\\n" "$1" | rpk topic produce --allow-auto-topic-creation "$2"', 'sh', text, step.topic], { seconds: step.timeout });
  if (r.exit !== 0) throw new StepFail('exit', `could not put the message on ${step.topic}: ${lastLine(ctx, r.error)}`);
  return { topic: step.topic, sent: true };
}

const key = (step) => `${step.service}/${step.topic}`;
const rows = (text) => text.split('\n').flatMap((l) => {
  const m = /^(\d+) (\d+)(?: (.*))?$/.exec(l.trim());
  return m ? [{ p: Number(m[1]), o: Number(m[2]), v: m[3] }] : [];
});

// The high watermark of every partition, empty ones too: the offset the next message there will get. A topic that does not exist yet has none.
async function marks(ctx, step) {
  const r = await exec(ctx, step.service, ['rpk', 'topic', 'describe', step.topic, '-p'], { seconds: 30 });
  if (r.exit !== 0) {
    if (r.error.includes('UNKNOWN_TOPIC_OR_PARTITION') || r.output.includes('UNKNOWN_TOPIC_OR_PARTITION')) return {};
    throw new StepFail('offsets', `could not read where ${step.topic} ends: ${lastLine(ctx, r.error)}`);
  }
  const ends = {};
  for (const line of r.output.split('\n')) {
    const m = /^(\d+)\s.*\s(\d+)\s*$/.exec(line.trim());
    if (m) ends[m[1]] = Number(m[2]);
    else if (/^\d/.test(line.trim())) throw new StepFail('offsets', `could not read where ${step.topic} ends: a partition row was not in the expected form (${cutTo(ctx, line.trim(), 80)})`);
  }
  if (!Object.keys(ends).length && r.output.split('\n').filter((l) => l.trim()).length > 1) throw new StepFail('offsets', `could not read where ${step.topic} ends: its description was not in the expected form`);
  return ends;
}

// Before a scenario's first step: where every partition of every topic its receive steps read ends.
async function noteEnds(ctx, steps) {
  const ends = {};
  for (const step of steps.filter((s) => s.kind === 'receive')) if (!(key(step) in ends)) ends[key(step)] = await marks(ctx, step);
  return ends;
}

// Reads each partition from its own mark, so nothing published before the scenario began counts, and a partition added later reads from 0.
async function receive(ctx, step, caps) {
  const deadline = Date.now() + step.within * 1000;
  const from = ctx.ends?.[key(step)] ?? {};
  let seen = 0;
  for (;;) {
    let now;
    try {
      now = await marks(ctx, step);
    } catch (e) {
      // A topic that is still being made can show a partition without its numbers yet: look again until the limit, and then say what it showed.
      if (!(e instanceof StepFail) || e.why !== 'offsets' || Date.now() >= deadline) throw e;
      await settle(sleep(1000));
      continue;
    }
    const values = [];
    for (const [p, end] of Object.entries(now)) {
      const start = from[p] ?? 0;
      if (end <= start) continue;
      const r = await exec(ctx, step.service, ['rpk', 'topic', 'consume', step.topic, '-p', p, '--offset', `${start}:end`, '--format', '%p %o %v\\n'], { seconds: Math.max(5, step.within) });
      if (r.exit === 0) values.push(...rows(r.output).filter((m) => m.p === Number(p) && m.o >= start).flatMap((m) => jsonLines(m.v ?? '')));
    }
    seen = values.length;
    const found = values.filter((v) => {
      try {
        subset(v, step.match, caps, 'message field');
        return true;
      } catch {
        return false;
      }
    });
    if (found.length) return { topic: step.topic, count: found.length, value: found[0] };
    if (Date.now() >= deadline) throw new StepFail('no-message', `no message on ${step.topic} matched within ${step.within} seconds (${seen} new messages seen)`);
    await settle(sleep(1000));
  }
}

async function called(ctx, step, caps) {
  const mock = ctx.manifest.mocks[step.api];
  const r = await exec(ctx, mock.service, ['curl', '-s', `http://localhost:${mock.port}/__admin/requests`], { max: 4 * MAX_BODY });
  let list;
  try {
    list = JSON.parse(r.output).requests ?? [];
  } catch {
    throw new StepFail('journal', `the ${step.api} mock did not return its request journal`);
  }
  const path = fill(step.path, caps);
  const hits = list.filter((q) => q.request?.method === step.method && String(q.request?.url ?? '').split('?')[0] === path && (step.status === undefined || (q.response?.status === step.status && !q.response?.fault))).filter((q) => {
    try {
      subset(JSON.parse(q.request.body ?? 'null'), step.body, caps, 'body field');
      return true;
    } catch {
      return false;
    }
  });
  if (hits.length !== step.count) throw new StepFail('count', `expected ${step.count} ${step.method} ${path}${step.status === undefined ? '' : ` answered ${step.status}`} to ${step.api}, saw ${hits.length}`);
  return { api: step.api, count: hits.length };
}

async function fault(ctx, step, caps) {
  const filled = fill(step, caps);
  try {
    return ctx.faults.apply(filled);
  } catch (e) {
    if (e instanceof FaultError) throw new StepFail(e.why, e.message);
    throw e;
  }
}

export const NODE_22 = 'this step needs Node 22, which has WebSocket built in';
const MAX_FRAMES = 500;

// Opens a WebSocket through the door, sends one message, and waits for a message that matches. Frames that are not JSON or are too large are skipped.
async function realtime(ctx, step, caps) {
  if (typeof globalThis.WebSocket !== 'function') throw new StepFail('node22', `${NODE_22}. This is Node ${process.versions.node}`);
  const { port, path } = doorTarget(ctx, step, caps);
  const sent = fill(step.send, caps);
  const text = typeof sent === 'string' ? sent : JSON.stringify(sent);
  return new Promise((resolve, reject) => {
    let socket;
    let frames = 0;
    let over = false;
    const end = (fn, value) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      abortSignal().removeEventListener('abort', aborted);
      try {
        socket?.close();
      } catch {
        // already closed
      }
      fn(value);
    };
    const timer = setTimeout(() => end(reject, new StepFail('no-message', `no message matched within ${step.within} seconds (${frames} seen)`)), step.within * 1000);
    const aborted = () => end(reject, new StepFail('aborted', 'the run was interrupted'));
    abortSignal().addEventListener('abort', aborted, { once: true });
    try {
      socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    } catch {
      return end(reject, new StepFail('unreachable', 'the WebSocket address was refused'));
    }
    const closed = () => end(reject, new StepFail('closed', `the connection closed before a message matched (${frames} seen)`));
    socket.onerror = () => end(reject, new StepFail('unreachable', 'the WebSocket did not open'));
    socket.onclose = closed;
    socket.onopen = () => {
      // Node 24 reports an error, not only a close, when the app drops an open connection.
      socket.onerror = closed;
      socket.send(text);
    };
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string' || event.data.length > MAX_BODY) return;
      if (++frames > MAX_FRAMES) return end(reject, new StepFail('too-many', `more than ${MAX_FRAMES} messages arrived and none matched`));
      let value;
      try {
        value = JSON.parse(event.data);
        subset(value, step.match, caps, 'message field');
      } catch {
        return;
      }
      end(resolve, { count: frames, value });
    };
  });
}

async function browser(ctx, step) {
  try {
    return await runBrowser(ctx, step);
  } catch (e) {
    if (e instanceof BrowserFail) throw new StepFail(e.why, e.message);
    throw e;
  }
}

const KINDS = { request, run, send, receive, called, fault, realtime, browser };

async function wait(ctx, step, caps) {
  const deadline = Date.now() + step.within * 1000;
  let last = null;
  for (;;) {
    try {
      const seen = await KINDS[step.poll.kind](ctx, { ...step.poll, timeout: Math.max(1, Math.ceil((deadline - Date.now()) / 1000)) }, caps);
      if (Date.now() > deadline) throw new StepFail('timeout', `the condition held, but after the ${step.within} seconds the scenario allows`);
      return seen;
    } catch (e) {
      if (!(e instanceof StepFail)) throw e;
      last = e;
    }
    await settle();
    if (Date.now() >= deadline - TIMER_SLACK_MS) throw new StepFail('timeout', `the condition did not hold within ${step.within} seconds (last: ${last.message})`);
    await settle(sleep((step.every ?? 1) * 1000));
  }
}

const cents = (n) => (Number.isInteger(n) ? `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}` : n);
export function pick(seen, spec) {
  const out = Object.create(null);
  for (const [name, how] of Object.entries(spec)) {
    const value = getPath(seen, typeof how === 'string' ? how : how.path);
    out[name] = value === undefined ? null : typeof how === 'object' ? cents(value) : value;
  }
  return out;
}

export function scrub(value, secrets = [], names = []) {
  let text = JSON.stringify(redact(value, names));
  for (const secret of secrets) text = text.split(JSON.stringify(secret).slice(1, -1)).join('<redacted>');
  return JSON.parse(text);
}

// ctx: root, manifest, file (the rendered compose file), door ({service: host port}), secrets, dir (where what each step saw is kept).
export async function runScenario(ctx, name, scenario, out = () => {}) {
  const caps = Object.create(null);
  const results = [];
  const store = (label, doc) => {
    const text = `${JSON.stringify(doc)}\n`;
    mkdirSync(join(ctx.dir, name), { recursive: true });
    writeFileSync(join(ctx.dir, name, `${label}.json`), text);
    return sha256(text);
  };
  const say = (line) => {
    if (!interrupted()) out(line);
  };
  const go = async (step, label, n) => {
    await settle();
    const started = new Date();
    const t0 = Date.now();
    let seen = null;
    let fail = null;
    ctx.at = { scenario: name, label };
    try {
      seen = await (step.kind === 'wait' ? wait : KINDS[step.kind])(ctx, step, caps);
    } catch (e) {
      if (!(e instanceof StepFail)) throw e;
      fail = e;
    }
    await settle();
    const kept = seen && step.capture ? pick(seen, step.capture.pick) : null;
    if (kept) caps[step.capture.name] = kept;
    const clean = (v) => scrub(v, ctx.secrets);
    const hash = store(label, { kind: step.kind, says: step.says, ok: !fail, ...(fail ? { why: fail.why, detail: clean(fail.message) } : {}), seen: seen ? clean(seen) : null, capture: kept ? clean(kept) : null });
    const result = { n, label, kind: step.kind, says: step.says, ok: !fail, ms: Date.now() - t0, at: started.toISOString(), hash, ...(step.capture ? { capture: step.capture.name } : {}), ...(fail ? { why: fail.why } : {}) };
    say(`  ${fail ? 'FAIL' : 'ok  '} ${label.replace('-', ' ')}. ${step.says}${fail ? `\n         ${clean(fail.message)}` : ''}`);
    results.push(result);
    return !fail;
  };
  try {
    ctx.ends = await noteEnds(ctx, [...scenario.steps, ...(scenario.cleanup ?? [])]);
  } catch (e) {
    if (!(e instanceof StepFail)) throw e;
    const hash = store('start', { kind: 'receive', says: 'Note where each topic ends.', ok: false, why: e.why, detail: e.message, seen: null, capture: null });
    say(`  FAIL start. ${e.message}`);
    return { name, ok: false, steps: [{ n: 0, label: 'start', kind: 'receive', says: 'Note where each topic ends.', ok: false, ms: 0, at: new Date().toISOString(), hash, why: e.why }] };
  }
  // Faults end with the steps, before the cleanup steps look at the system, and again if anything threw.
  const endFaults = () => {
    if (!ctx.faults.active().length) return;
    const n = ctx.faults.active().length;
    const left = ctx.faults.undoAll('cleanup');
    const label = `faults-${results.length + 1}`;
    const hash = store(label, { kind: 'fault', says: 'Undo every fault the scenario left active.', ok: !left.length, ...(left.length ? { why: 'undo', detail: left.join('; ') } : {}) });
    results.push({ n: results.length + 1, label, kind: 'fault', says: 'Undo every fault the scenario left active.', ok: !left.length, ms: 0, at: new Date().toISOString(), hash, ...(left.length ? { why: 'undo' } : {}) });
    say(`  ${left.length ? `FAIL faults. ${left.join('; ')}` : `ok   faults. ${n} fault${n === 1 ? ' was' : 's were'} still active after the steps and ${n === 1 ? 'was' : 'were'} undone`}`);
  };
  ctx.faults ??= createFaults(ctx);
  ctx.faults.scenario = name;
  try {
    for (const [i, step] of scenario.steps.entries()) if (!(await go(step, `step-${i + 1}`, i + 1))) break;
    endFaults();
    for (const [i, step] of (scenario.cleanup ?? []).entries()) await go(step, `cleanup-${i + 1}`, scenario.steps.length + i + 1);
  } finally {
    ctx.faults.undoAll('error');
  }
  const faults = ctx.faults.log.filter((l) => l.scenario === name).map(({ id, scenario: _, ...rest }) => rest);
  return { name, ok: results.every((r) => r.ok), steps: results, ...(faults.length ? { faults } : {}) };
}
