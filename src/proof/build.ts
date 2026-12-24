// Gathers what a report shows from the run records, the run caches and the phase folder. Nothing here writes HTML.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { driftSince } from '../gate/index.ts';
import { codeFingerprint, fingerprintOf } from '../gate/io/index.ts';
import { captures, compareScenario } from '../lib/sim/compare.mjs';
import { loadManifest } from '../lib/sim/manifest.mjs';
import { loadScenarios } from '../lib/sim/scenario.mjs';
import { CACHE, RUNS } from '../lib/sim/session.mjs';
import { scanStack } from '../stack/io/index.ts';
import { judgeProof } from './io/record';
import { sealedFacts } from './record';
import { approvalFile, gitHead, phaseDir, ppPath, proofRequired, readJson, readText, runFile, SCOPE_LINES, scopeField, scopeText, sha256, simDigests, simHash } from '../lib/project.mjs';
import { pluginFile } from '../phase/io/index.ts';
import { ReportRefusal } from './refusal';

export { ReportRefusal };

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,250}$/;

export function loadRuns(root, compared) {
  const ids = compared?.runs;
  if (!Array.isArray(ids) || ids.length !== 3 || !ids.every((id) => typeof id === 'string' && RUN_ID.test(id))) throw new ReportRefusal('the record of the last run is damaged. Run phaseproof proof');
  return ids.map((id) => {
    const record = readJson(join(RUNS(root), `${id}.json`), null);
    if (!record?.seal || !Array.isArray(record.scenarios) || !record.fingerprint || !record.sim) throw new ReportRefusal(`the record of run ${id} is missing or damaged. Run phaseproof proof`);
    return { record, dir: join(CACHE(root), id) };
  });
}

// A file of a run's cache, only if it is still what the run recorded.
function kept(run, scenario, file, hash) {
  const text = readText(join(run.dir, scenario, file));
  if (text === null || sha256(text) !== hash) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const ref = (s) => s.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, '(the $1 kept earlier)');
// How a value that came from the project is shown. Words and enums phaseproof sets itself never go through it.
const AS_IS = { text: (s) => s, whole: (s) => s, deep: (v) => v };
const val = (v, hide) => (typeof v === 'string' ? `"${ref(hide.text(v))}"` : ref(JSON.stringify(hide.deep(v)) ?? 'nothing'));
const list = (entries, hide, joiner = ' is ') => entries.map(([k, v]) => `${hide.text(k)}${joiner}${val(v, hide)}`).join(', ');

// A step as written, or what it saw: its own field names and its kind and action stay, everything under them is the project's.
function shown(value, hide) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return hide.deep(value);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'kind' || k === 'action' ? v : k === 'expect' || k === 'poll' ? shown(v, hide) : hide.deep(v)]));
}
const seconds = (n) => `${n} second${n === 1 ? '' : 's'}`;
const at = (value, path) => path.split('.').reduce((o, k) => (o !== null && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined), value);
const FAULTS = { stop: 'is stopped', start: 'is started again', pause: 'is paused', resume: 'carries on', disconnect: 'is cut off from the network', connect: 'is connected again', slow: 'answers slowly', error: 'answers with an error', drop: 'drops the connection', restore: 'answers normally again' };

export function expected(step, hide = AS_IS) {
  const e = step.expect ?? {};
  switch (step.kind) {
    case 'request': {
      const parts = [];
      if (e.status !== undefined) parts.push(`status ${[].concat(e.status).join(' or ')}`);
      if (e.json) parts.push(list(Object.entries(e.json), hide));
      if (e.headers) parts.push(list(Object.entries(e.headers), hide, ' header holds '));
      return parts.length ? `An answer with ${parts.join(', ')}.` : 'An answer.';
    }
    case 'run':
      return `The command ends with code ${e.exit ?? 0}${e.output ? ` and prints ${val(e.output.contains, hide)}` : ''}.`;
    case 'send':
      return `The message is put on ${hide.text(step.topic)}.`;
    case 'receive':
      return `A message on ${hide.text(step.topic)}${step.match ? ` where ${list(Object.entries(step.match), hide)}` : ''}, within ${seconds(step.within)}.`;
    case 'called':
      return `${hide.text(step.api)} receives ${step.method} ${ref(hide.text(step.path))} exactly ${step.count} time${step.count === 1 ? '' : 's'}${step.status === undefined ? '' : `, answered ${step.status}`}.`;
    case 'fault':
      return `${step.service === undefined ? `The ${hide.text(step.api)} API` : ref(hide.text(step.service))} ${FAULTS[step.action] ?? step.action}.`;
    case 'realtime':
      return `A message back where ${list(Object.entries(step.match ?? {}), hide)}, within ${seconds(step.within)}.`;
    case 'browser':
      return 'The browser can do this on the page.';
    case 'wait':
      return `Within ${seconds(step.within)}: ${expected(step.poll ?? {}, hide).replace(/^(An?|The) /, (m) => m.toLowerCase())}`;
    default:
      return 'It works.';
  }
}

export function happened(step, seen, hide = AS_IS) {
  const kind = step.kind === 'wait' ? step.poll?.kind : step.kind;
  const inner = step.kind === 'wait' ? step.poll : step;
  if (!seen) return 'It held.';
  switch (kind) {
    case 'request': {
      const parts = [`status ${seen.status}`];
      for (const path of Object.keys(inner.expect?.json ?? {})) parts.push(`${hide.text(path)} is ${val(at(seen.json, path), hide)}`);
      return `The answer had ${parts.join(', ')}.`;
    }
    case 'run':
      return `It ended with code ${seen.exit}.`;
    case 'send':
      return 'Sent.';
    case 'receive':
      return `${seen.count} matching message${seen.count === 1 ? '' : 's'} arrived.`;
    case 'called':
      return `Seen ${seen.count} time${seen.count === 1 ? '' : 's'}.`;
    case 'fault':
      return 'Done.';
    case 'realtime':
      return `It arrived (message ${seen.count} on the connection).`;
    case 'browser':
      return `It did. ${seen.screenshots?.length ?? 0} screenshot${seen.screenshots?.length === 1 ? '' : 's'} and ${seen.videos ?? 0} video${seen.videos === 1 ? '' : 's'} were kept.`;
    default:
      return 'It held.';
  }
}

function stepsOf(run, scenario, def, hide) {
  const byLabel = new Map(scenario.steps.map((s) => [s.label, s]));
  const planned = [...(def?.steps ?? []).map((s, i) => [`step-${i + 1}`, s]), ...(def?.cleanup ?? []).map((s, i) => [`cleanup-${i + 1}`, s])];
  const labels = new Set(planned.map(([label]) => label));
  for (const s of scenario.steps) if (!labels.has(s.label)) planned.push([s.label, { kind: s.kind, says: s.says }]);
  return planned.map(([label, step]) => {
    const result = byLabel.get(label);
    const base = { label, says: hide.whole(step.says ?? result?.says ?? label), cleanup: label.startsWith('cleanup-'), expected: expected(step, hide), asked: def ? shown(step, hide) : null };
    if (!result) return { ...base, state: 'not run', happened: 'Not run, because an earlier step failed.' };
    const detail = kept(run, scenario.name, `${label}.json`, result.hash);
    if (!detail) return { ...base, state: result.ok ? 'ok' : 'failed', happened: 'What this step saw is no longer on disk as the run recorded it, so it is not shown.' };
    return { ...base, state: result.ok ? 'ok' : 'failed', happened: result.ok ? happened(step, detail.seen, hide) : `It failed: ${detail.detail ? hide.text(detail.detail) : result.why}`, saw: detail.seen === null ? null : shown(detail.seen, hide) };
  });
}

// Adds a file of a run's evidence to the list the output copies; its hash is checked there. Returns its place in the list, or null.
function asset(assets, run, entry) {
  if (!entry || typeof entry.file !== 'string' || !SAFE_FILE.test(entry.file) || typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.sha256)) return null;
  const found = assets.findIndex((a) => a.sha256 === entry.sha256);
  if (found !== -1) return found;
  const ext = entry.file.endsWith('.webm') ? 'webm' : 'png';
  return assets.push({ from: join(run.dir, 'evidence', entry.file), sha256: entry.sha256, ext }) - 1;
}

function evidenceOf(assets, runs, name, screens, hide) {
  const [b1, , after] = runs;
  const mine = (run) => (run.record.evidence ?? []).filter((e) => e.scenario === name);
  const find = (run, kind, s) => mine(run).find((e) => e.kind === kind && e.step === s.step && e.name === s.name);
  const shots = (screens ?? []).map((s) => ({
    name: hide.text(s.name),
    status: s.status,
    before: s.status === 'same' || s.status === 'new' ? null : asset(assets, b1, find(b1, 'screenshot', s)),
    after: s.status === 'gone' ? null : asset(assets, after, find(after, 'screenshot', s)),
    diff: s.status === 'changed' ? asset(assets, after, find(after, 'diff', s)) : null,
  }));
  const videos = [];
  for (const e of mine(after).filter((x) => x.kind === 'video')) videos.push({ name: hide.text(e.name), asset: e.large ? null : asset(assets, after, e), note: e.large ? `The video is over 50 MB, so it is not in the report. It is at .phaseproof/cache/sim/${after.record.run}/evidence/${hide.text(e.file)}` : null });
  const traces = mine(after).filter((e) => e.kind === 'trace').map((e) => `.phaseproof/cache/sim/${after.record.run}/evidence/${hide.text(e.file)}`);
  return { shots, videos, traces };
}

function captureRows(cmp, hide) {
  const row = (status) => (c) => ({ name: hide.text(`${c.capture}.${c.field}`), status, before: hide.deep(c.before ?? c.was), after: hide.deep(c.after ?? c.then) });
  return [...(cmp.changed ?? []).map(row('changed')), ...(cmp.noisy ?? []).map(row('noisy')), ...(cmp.same ?? []).map(row('same'))];
}

function compared(root, runs, name, rules, stored) {
  try {
    return compareScenario(name, runs, rules);
  } catch (e) {
    for (const run of runs) {
      try {
        captures(run, name);
      } catch {
        return { name, status: stored?.status ?? 'failed', note: 'The values the runs saw are no longer on disk as recorded, so they are not shown.', changed: [], screens: stored?.screens };
      }
    }
    throw e;
  }
}

function caseStatus(ran, cmp, listed) {
  if (!ran.ok) return ['failed', 'A step failed on the new code.'];
  if (cmp.status === 'failed') return ['failed', cmp.note ?? 'A run failed.'];
  if (cmp.status === 'noisy') return ['noisy', 'The old code gave different results on two runs, so a change here cannot be judged.'];
  if (cmp.status === 'changed' && !listed) return ['unexpected', 'The behaviour changed, and the plan for this phase does not say it should.'];
  if (cmp.status === 'unchanged' && listed) return ['unexpected', 'The plan for this phase says this should change, and it did not.'];
  return ['passed', cmp.status === 'changed' ? 'It changed, as the plan for this phase says it should.' : null];
}

function caseOf(root, runs, result, context) {
  const after = runs[2];
  const { name } = result;
  let def = kept(after, name, 'scenario.json', result.def);
  const notes = [];
  if (!def) {
    def = context.current.get(name) ?? null;
    notes.push(def ? 'The scenario as it ran is no longer on disk. The title and steps below are read from sim/ as it is now.' : 'The scenario as it ran is no longer on disk.');
  }
  const cmp = compared(root, runs, name, context.noise, context.stored.get(name));
  const [status, reason] = caseStatus(result, cmp, context.listed.includes(name));
  if (cmp.note && cmp.status !== 'failed') notes.push(cmp.note);
  const steps = stepsOf(after, result, def, context.hide);
  const beforeFailure = cmp.status === 'failed' && result.ok ? cmp.note : null;
  const { hide } = context;
  return {
    name: hide.text(name),
    title: hide.whole(def?.title ?? name),
    why: hide.whole(def?.why ?? ''),
    manual: (def?.manual ?? []).map((m) => hide.whole(m)),
    status,
    reason,
    beforeFailure,
    ms: result.steps.reduce((sum, s) => sum + (Number.isFinite(s.ms) ? s.ms : 0), 0),
    steps,
    compare: { status: cmp.status, rows: captureRows(cmp, hide) },
    ...evidenceOf(context.assets, runs, name, cmp.screens, hide),
    notes,
  };
}

const faultsIn = (c) => c.steps.filter((s) => s.asked?.kind === 'fault' && !['restore', 'start', 'resume', 'connect'].includes(s.asked.action));

export const failureRows = (cases) => cases.filter((c) => faultsIn(c).length).map((c) => ({
  title: c.title,
  broken: faultsIn(c).map((s) => s.says).join(' '),
  expected: c.why,
  happened: c.status === 'passed' ? 'Every step held.' : c.steps.find((s) => s.state === 'failed')?.happened ?? c.reason,
}));

function checksOf(root, phase, hide) {
  const run = readJson(runFile(root, phase), null);
  if (!Array.isArray(run?.results)) return { results: [], note: 'No check run is recorded for this phase.' };
  let note = null;
  const now = run.fingerprint && run.base ? codeFingerprint(root, run.base) : null;
  if (now) {
    const drift = driftSince(run.fingerprint, now);
    if (drift.changed.length || drift.fresh.length) note = 'These checks ran before the latest code changes.';
  }
  return { ranAt: run.ranAt, note, results: run.results.map((r) => ({ cmd: hide.text(String(r.cmd)), ok: r.code === 0, ms: r.ms, tail: hide.text(String(r.tail ?? '')) })) };
}

function stackOf(root, hide) {
  let map = readJson(ppPath(root, 'stack.json'), null);
  if (!Array.isArray(map?.entries)) {
    try {
      map = scanStack(root);
    } catch {
      return [];
    }
  }
  return map.entries.slice(0, 60).map((e) => ({ kind: String(e.kind), name: hide.text(String(e.name)), folder: hide.text(String(e.folder)) }));
}

function environmentOf(root, runs, manifest, hide) {
  const [before, , after] = runs.map((r) => r.record);
  const used = after.used ?? {};
  const services = [...new Set([...Object.keys(used), ...Object.keys(after.images)])].sort();
  const images = services.map((service) => ({
    service: hide.text(service),
    image: hide.text(used[service]?.image ?? ''),
    id: after.images[service]?.id ?? used[service]?.id ?? '',
    how: after.images[service]?.how ?? 'a published image, the same in both runs',
    before: before.images[service] ? { id: before.images[service].id, how: before.images[service].how, ref: before.images[service].ref && hide.text(before.images[service].ref) } : null,
  }));
  const browser = after.browser ? (after.browser.mode === 'container' ? { image: hide.text(after.browser.image), id: after.browser.imageId, how: `Playwright ${after.browser.playwright}, inside the sealed network` } : { how: 'a browser on this machine, NOT sealed' }) : null;
  return { stack: stackOf(root, hide), images, browser, mocks: Object.entries(manifest.mocks ?? {}).map(([api, m]) => ({ api: hide.text(api), service: hide.text(m.service) })) };
}

// The phase's own title: the first heading of scope.md without the number the page already shows, or the folder's name.
export function phaseTitle(scope, folder) {
  const first = /^#[ \t]+(.*)$/.exec(String(scope ?? '').split('\n')[0].trim())?.[1] ?? '';
  return first.replace(/^phase[ \t]+\d+[ \t]*[-:.]?[ \t]*/i, '').trim() || folder;
}

// A scenario name can be a secret too: only the name is replaced in a problem, never phaseproof's words around it.
function problemsShown(problems, names, hide) {
  const swaps = [...new Set(names)].sort((a, b) => b.length - a.length).map((n) => [n, hide.text(n)]).filter(([n, to]) => n !== to);
  return problems.map((p) => swaps.reduce((text, [n, to]) => text.replaceAll(n, to), p));
}

// The model of one report and the evidence files it refers to by place in the list. hide: how project values are shown.
// fresh: the runs were made just now and their proof record is not written yet.
export function buildModel(root, phase, record, { hide = AS_IS, fresh = false } = {}) {
  const runs = loadRuns(root, record);
  const after = runs[2].record;
  let manifest = {};
  let current = new Map();
  try {
    manifest = loadManifest(root);
    current = new Map(loadScenarios(root, manifest).map((s) => [s.name, s.scenario]));
  } catch {
    // the run records carry what ran; the page says what it could not read
  }
  const assets = [];
  const listed = record.listed ?? [];
  const context = { assets, listed, current, hide, noise: manifest.noise ?? [], stored: new Map((record.results ?? []).map((r) => [r.name, r])) };
  const cases = after.scenarios.map((result) => caseOf(root, runs, result, context));
  const problems = record.problems ?? [];
  const notRun = record.notRun ?? [];
  const sealed = sealedFacts(runs);
  const notes = [];
  const approval = readJson(approvalFile(root, phase), null);
  const now = fingerprintOf(root, phase, { kind: 'code', base: approval?.base ?? approval?.head ?? gitHead(root) });
  if (after.fingerprint.after !== null && now !== null && now !== after.fingerprint.after) notes.push('The code has changed since this run. It does not describe the code as it is now.');
  if (simHash(simDigests(root)) !== after.sim.after) notes.push('The files under sim/ have changed since this run.');
  if (!fresh && proofRequired(root, phase)) {
    const proof = judgeProof(root, phase);
    if (!proof.record || proof.record.runs.join() !== record.runs.join()) notes.push('This page is not from the run the gate would accept as proof.');
  }
  const failed = problems.length || !runs.every((r) => r.record.counts === true);
  return {
    assets,
    model: {
      phase,
      name: hide.text(phaseTitle(scopeText(root, phase), phaseDir(root, phase)?.split(/[\\/]/).pop() ?? `phase-${phase}`)),
      goal: hide.text(scopeField(scopeText(root, phase), SCOPE_LINES.goal) ?? ''),
      verdict: failed ? 'FAILED' : notRun.length ? 'INCOMPLETE' : 'PASSED',
      sealed: sealed.containers && sealed.browser !== false,
      unsealed: [...(sealed.containers ? [] : ['The simulation could reach outside its own network.']), ...(sealed.browser === false ? ['A browser step ran on this machine, not inside the sealed network.'] : [])],
      commit: after.commit ?? '',
      date: after.at ?? '',
      problems: problemsShown(problems, [...after.scenarios.map((s) => s.name), ...listed], hide),
      notRun: notRun.map((n) => hide.text(n)),
      notes,
      cases,
      failures: failureRows(cases),
      checks: checksOf(root, phase, hide),
      environment: environmentOf(root, runs, manifest, hide),
    },
  };
}

export const reportId = (record) => sha256(JSON.stringify([record.runs, record.phase])).slice(0, 16);
export const templateText = (name) => readFileSync(pluginFile('templates', 'proof', name), 'utf8').replace(/\r\n/g, '\n');
