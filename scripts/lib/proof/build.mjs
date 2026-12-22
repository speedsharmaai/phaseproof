// Gathers what a report shows from the run records, the run caches and the phase folder. Nothing here writes HTML.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeFingerprint, driftSince, fingerprintOf } from '../drift.mjs';
import { captures, compareScenario } from '../sim/compare.mjs';
import { loadManifest } from '../sim/manifest.mjs';
import { loadScenarios } from '../sim/scenario.mjs';
import { CACHE, RUNS } from '../sim/session.mjs';
import { scanStack } from '../stack.mjs';
import { judgeProof, sealedFacts } from './record.mjs';
import { approvalFile, gitHead, phaseDir, ppPath, proofRequired, readJson, readText, runFile, scopeField, scopeText, sha256, simDigests, simHash } from '../project.mjs';

export class ReportRefusal extends Error {}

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
const val = (v) => (typeof v === 'string' ? `"${ref(v)}"` : ref(JSON.stringify(v) ?? 'nothing'));
const list = (entries, joiner = ' is ') => entries.map(([k, v]) => `${k}${joiner}${val(v)}`).join(', ');
const seconds = (n) => `${n} second${n === 1 ? '' : 's'}`;
const at = (value, path) => path.split('.').reduce((o, k) => (o !== null && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined), value);
const FAULTS = { stop: 'is stopped', start: 'is started again', pause: 'is paused', resume: 'carries on', disconnect: 'is cut off from the network', connect: 'is connected again', slow: 'answers slowly', error: 'answers with an error', drop: 'drops the connection', restore: 'answers normally again' };

export function expected(step) {
  const e = step.expect ?? {};
  switch (step.kind) {
    case 'request': {
      const parts = [];
      if (e.status !== undefined) parts.push(`status ${[].concat(e.status).join(' or ')}`);
      if (e.json) parts.push(list(Object.entries(e.json)));
      if (e.headers) parts.push(list(Object.entries(e.headers), ' header holds '));
      return parts.length ? `An answer with ${parts.join(', ')}.` : 'An answer.';
    }
    case 'run':
      return `The command ends with code ${e.exit ?? 0}${e.output ? ` and prints ${val(e.output.contains)}` : ''}.`;
    case 'send':
      return `The message is put on ${step.topic}.`;
    case 'receive':
      return `A message on ${step.topic}${step.match ? ` where ${list(Object.entries(step.match))}` : ''}, within ${seconds(step.within)}.`;
    case 'called':
      return `${step.api} receives ${step.method} ${ref(step.path)} exactly ${step.count} time${step.count === 1 ? '' : 's'}${step.status === undefined ? '' : `, answered ${step.status}`}.`;
    case 'fault':
      return `${step.service === undefined ? `The ${step.api} API` : ref(step.service)} ${FAULTS[step.action] ?? step.action}.`;
    case 'realtime':
      return `A message back where ${list(Object.entries(step.match ?? {}))}, within ${seconds(step.within)}.`;
    case 'browser':
      return 'The browser can do this on the page.';
    case 'wait':
      return `Within ${seconds(step.within)}: ${expected(step.poll ?? {}).replace(/^(An?|The) /, (m) => m.toLowerCase())}`;
    default:
      return 'It works.';
  }
}

export function happened(step, seen) {
  const kind = step.kind === 'wait' ? step.poll?.kind : step.kind;
  const inner = step.kind === 'wait' ? step.poll : step;
  if (!seen) return 'It held.';
  switch (kind) {
    case 'request': {
      const parts = [`status ${seen.status}`];
      for (const path of Object.keys(inner.expect?.json ?? {})) parts.push(`${path} is ${val(at(seen.json, path))}`);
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

function stepsOf(run, scenario, def) {
  const byLabel = new Map(scenario.steps.map((s) => [s.label, s]));
  const planned = [...(def?.steps ?? []).map((s, i) => [`step-${i + 1}`, s]), ...(def?.cleanup ?? []).map((s, i) => [`cleanup-${i + 1}`, s])];
  const labels = new Set(planned.map(([label]) => label));
  for (const s of scenario.steps) if (!labels.has(s.label)) planned.push([s.label, { kind: s.kind, says: s.says }]);
  return planned.map(([label, step]) => {
    const result = byLabel.get(label);
    const base = { label, says: step.says ?? result?.says ?? label, cleanup: label.startsWith('cleanup-'), expected: expected(step), asked: def ? step : null };
    if (!result) return { ...base, state: 'not run', happened: 'Not run, because an earlier step failed.' };
    const detail = kept(run, scenario.name, `${label}.json`, result.hash);
    if (!detail) return { ...base, state: result.ok ? 'ok' : 'failed', happened: 'What this step saw is no longer on disk as the run recorded it, so it is not shown.' };
    return { ...base, state: result.ok ? 'ok' : 'failed', happened: result.ok ? happened(step, detail.seen) : `It failed: ${detail.detail ?? result.why}`, saw: detail.seen };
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

function evidenceOf(assets, runs, name, screens) {
  const [b1, , after] = runs;
  const mine = (run) => (run.record.evidence ?? []).filter((e) => e.scenario === name);
  const find = (run, kind, s) => mine(run).find((e) => e.kind === kind && e.step === s.step && e.name === s.name);
  const shots = (screens ?? []).map((s) => ({
    name: s.name,
    status: s.status,
    before: s.status === 'same' || s.status === 'new' ? null : asset(assets, b1, find(b1, 'screenshot', s)),
    after: s.status === 'gone' ? null : asset(assets, after, find(after, 'screenshot', s)),
    diff: s.status === 'changed' ? asset(assets, after, find(after, 'diff', s)) : null,
  }));
  const videos = [];
  for (const e of mine(after).filter((x) => x.kind === 'video')) videos.push({ name: e.name, asset: e.large ? null : asset(assets, after, e), note: e.large ? `The video is over 50 MB, so it is not in the report. It is at .phaseproof/cache/sim/${after.record.run}/evidence/${e.file}` : null });
  const traces = mine(after).filter((e) => e.kind === 'trace').map((e) => `.phaseproof/cache/sim/${after.record.run}/evidence/${e.file}`);
  return { shots, videos, traces };
}

function captureRows(cmp) {
  const row = (status) => (c) => ({ name: `${c.capture}.${c.field}`, status, before: c.before ?? c.was, after: c.after ?? c.then });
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
  const steps = stepsOf(after, result, def);
  const beforeFailure = cmp.status === 'failed' && result.ok ? cmp.note : null;
  return {
    name,
    title: def?.title ?? name,
    why: def?.why ?? '',
    manual: def?.manual ?? [],
    status,
    reason,
    beforeFailure,
    ms: result.steps.reduce((sum, s) => sum + (Number.isFinite(s.ms) ? s.ms : 0), 0),
    steps,
    compare: { status: cmp.status, rows: captureRows(cmp) },
    ...evidenceOf(context.assets, runs, name, cmp.screens),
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

function checksOf(root, phase) {
  const run = readJson(runFile(root, phase), null);
  if (!Array.isArray(run?.results)) return { results: [], note: 'No check run is recorded for this phase.' };
  let note = null;
  const now = run.fingerprint && run.base ? codeFingerprint(root, run.base) : null;
  if (now) {
    const drift = driftSince(run.fingerprint, now);
    if (drift.changed.length || drift.fresh.length) note = 'These checks ran before the latest code changes.';
  }
  return { ranAt: run.ranAt, note, results: run.results.map((r) => ({ cmd: String(r.cmd), ok: r.code === 0, ms: r.ms, tail: String(r.tail ?? '') })) };
}

function stackOf(root) {
  let map = readJson(ppPath(root, 'stack.json'), null);
  if (!Array.isArray(map?.entries)) {
    try {
      map = scanStack(root);
    } catch {
      return [];
    }
  }
  return map.entries.slice(0, 60).map((e) => ({ kind: String(e.kind), name: String(e.name), folder: String(e.folder) }));
}

function environmentOf(root, runs, manifest) {
  const [before, , after] = runs.map((r) => r.record);
  const used = after.used ?? {};
  const services = [...new Set([...Object.keys(used), ...Object.keys(after.images)])].sort();
  const images = services.map((service) => ({
    service,
    image: used[service]?.image ?? '',
    id: after.images[service]?.id ?? used[service]?.id ?? '',
    how: after.images[service]?.how ?? 'a published image, the same in both runs',
    before: before.images[service] ? { id: before.images[service].id, how: before.images[service].how, ref: before.images[service].ref } : null,
  }));
  const browser = after.browser ? (after.browser.mode === 'container' ? { image: after.browser.image, id: after.browser.imageId, how: `Playwright ${after.browser.playwright}, inside the sealed network` } : { how: 'a browser on this machine, NOT sealed' }) : null;
  return { stack: stackOf(root), images, browser, mocks: Object.entries(manifest.mocks ?? {}).map(([api, m]) => ({ api, service: m.service })) };
}

// The model of one report, unredacted, and the evidence files it refers to by place in the list.
export function buildModel(root, phase, record) {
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
  const context = { assets, listed, current, noise: manifest.noise ?? [], stored: new Map((record.results ?? []).map((r) => [r.name, r])) };
  const cases = after.scenarios.map((result) => caseOf(root, runs, result, context));
  const problems = record.problems ?? [];
  const sealed = sealedFacts(runs);
  const notes = [];
  const approval = readJson(approvalFile(root, phase), null);
  const now = fingerprintOf(root, phase, 'code', approval?.base ?? approval?.head ?? gitHead(root));
  if (after.fingerprint.after !== null && now !== null && now !== after.fingerprint.after) notes.push('The code has changed since this run. It does not describe the code as it is now.');
  if (simHash(simDigests(root)) !== after.sim.after) notes.push('The files under sim/ have changed since this run.');
  if (proofRequired(root, phase)) {
    const proof = judgeProof(root, phase);
    if (!proof.record || proof.record.runs.join() !== record.runs.join()) notes.push('This page is not from the run the gate would accept as proof.');
  }
  return {
    assets,
    model: {
      phase,
      name: phaseDir(root, phase)?.split(/[\\/]/).pop() ?? `phase-${phase}`,
      goal: scopeField(scopeText(root, phase), 'Goal') ?? '',
      verdict: problems.length || !runs.every((r) => r.record.counts === true) ? 'FAILED' : 'PASSED',
      sealed: sealed.containers && sealed.browser !== false,
      unsealed: [...(sealed.containers ? [] : ['The simulation could reach outside its own network.']), ...(sealed.browser === false ? ['A browser step ran on this machine, not inside the sealed network.'] : [])],
      commit: after.commit ?? '',
      date: after.at ?? '',
      problems,
      notes,
      cases,
      failures: failureRows(cases),
      checks: checksOf(root, phase),
      environment: environmentOf(root, runs, manifest),
    },
  };
}

export const reportId = (record) => sha256(JSON.stringify([record.runs, record.phase])).slice(0, 16);
export const templateText = (name) => readFileSync(new URL(`../../../templates/proof/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
