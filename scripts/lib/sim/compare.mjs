import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { SimRefusal } from './run.mjs';
import { RUNS, addWorktree, guarded, load, parseRunArgs, runOnce } from './session.mjs';
import { normalise } from './drift.mjs';
import { loadScenarios } from './scenario.mjs';
import { getPath } from './steps.mjs';
import { checkpoint } from './signals.mjs';
import { approvalFile, currentPhase, ppPath, readJson, SCOPE_LINES, scopeList, scopeText, sha256, writeJson } from '../project.mjs';

const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

export { normalise };

// What a run kept under each capture name, read back from cache/ and checked against the hash in its record.
export function captures(run, name) {
  const found = run.record.scenarios.find((s) => s.name === name);
  const out = {};
  for (const step of found?.steps ?? []) {
    if (!step.capture) continue;
    let text;
    try {
      text = readFileSync(join(run.dir, name, `${step.label}.json`), 'utf8');
    } catch {
      throw new SimRefusal(`what ${name} step ${step.n} saw is missing from .phaseproof/cache/sim/. Run it again`);
    }
    if (sha256(text) !== step.hash) throw new SimRefusal(`what ${name} step ${step.n} saw does not match the hash in its record, so it was changed after the run. Run it again`);
    out[step.capture] = JSON.parse(text).capture ?? {};
  }
  return out;
}

// The screenshots a run took in one scenario, by step and name. The first before run wrote the references; the second before run and the after run were compared with them.
const screens = (run, name) => new Map((run.record.evidence ?? []).filter((e) => e.scenario === name && e.kind === 'screenshot').map((e) => [`${e.step}/${e.name}`, e]));

export function compareScreens(name, [b1, b2, a]) {
  const [first, again, after] = [b1, b2, a].map((r) => screens(r, name));
  const out = [];
  for (const [key, shot] of after) {
    const diff = shot.diff ? `.phaseproof/cache/sim/${a.record.run}/evidence/${shot.diff}` : null;
    // A screenshot the first before run took must have been compared, and found the same, by the second; anything else (changed, missing, written, new) means the before side cannot be trusted.
    const trusted = !first.has(key) || again.get(key)?.verdict === 'same';
    const status = !trusted ? 'noisy' : !first.has(key) || ['new', 'written'].includes(shot.verdict) ? 'new' : shot.verdict === 'changed' ? 'changed' : 'same';
    out.push({ step: shot.step, name: shot.name, status, ...(diff && status === 'changed' ? { diff } : {}) });
  }
  for (const [key, shot] of first) if (!after.has(key)) out.push({ step: shot.step, name: shot.name, status: 'gone' });
  return out;
}

export function compareScenario(name, [b1, b2, a], rules) {
  const bad = [[b1, 'before'], [b2, 'before (second run)'], [a, 'after']].map(([r, role]) => [r.record.scenarios.find((s) => s.name === name), role]).find(([s]) => !s?.ok);
  if (bad) {
    const step = bad[0]?.steps.find((s) => !s.ok);
    return { name, status: 'failed', note: `${bad[1]} run: ${bad[0] ? `step ${step?.n} failed (${step?.why})` : 'the scenario did not run'}`, changed: [], noisy: [] };
  }
  const [c1, c2, c3] = [b1, b2, a].map((r) => captures(r, name));
  const changed = [];
  const noisy = [];
  const same = [];
  for (const cap of Object.keys(c3)) {
    for (const field of new Set([c1, c2, c3].flatMap((c) => Object.keys(c[cap] ?? {})))) {
      const rule = rules.find((r) => r.scenario === name && r.capture === cap && r.field === field);
      if (rule?.rule === 'ignore') continue;
      const [x, y, z] = [c1, c2, c3].map((c) => normalise(c[cap]?.[field], rule));
      if (!isDeepStrictEqual(x, y)) noisy.push({ capture: cap, field, was: x, then: y });
      else if (!isDeepStrictEqual(x, z)) changed.push({ capture: cap, field, before: x, after: z });
      else same.push({ capture: cap, field, before: x, after: z });
    }
  }
  const shots = compareScreens(name, [b1, b2, a]);
  const moved = shots.some((s) => ['changed', 'new', 'gone'].includes(s.status));
  return { name, status: noisy.length || shots.some((s) => s.status === 'noisy') ? 'noisy' : changed.length || moved ? 'changed' : 'unchanged', changed, noisy, same, ...(shots.length ? { screens: shots } : {}) };
}

const screenLine = (name, s) => `${name} / ${s.name}: ${s.status}${s.diff ? `  difference image: ${s.diff}` : ''}${s.status === 'noisy' ? '  it differs between two runs of the same before image' : ''}`;

export function describe(r) {
  const shots = (r.screens ?? []).map((s) => screenLine(r.name, s));
  return [...describeCaptures(r), ...shots];
}

function describeCaptures(r) {
  if (r.status === 'failed') return [`${r.name}: FAILED  ${r.note}`];
  if (r.status === 'unchanged') return [`${r.name}: unchanged`];
  if (r.status === 'noisy') return [`${r.name}: noisy`, ...r.noisy.map((n) => `  ${n.capture}.${n.field} differs between two runs of the same before image: ${show(n.was)} then ${show(n.then)}. A noise rule in sim/sim.json may cover it, the narrowest one`)];
  if (r.changed.length === 1) return [`${r.name}: changed  before ${show(r.changed[0].before)}  after ${show(r.changed[0].after)}`];
  return [`${r.name}: changed`, ...r.changed.map((c) => `  ${c.capture}.${c.field}  before ${show(c.before)}  after ${show(c.after)}`)];
}

export function judge(results, listed, runs) {
  const problems = [];
  const names = results.map((r) => r.name);
  for (const r of results) {
    if (r.status === 'failed') problems.push(`${r.name} did not pass: ${r.note}`);
    if (r.status === 'noisy') problems.push(`${r.name} is noisy, so a change in it cannot be trusted`);
    if (r.status === 'changed' && !listed.includes(r.name)) problems.push(`${r.name} changed, and **Changes behaviour:** in the scope does not list it`);
  }
  for (const name of listed) {
    if (!names.includes(name)) problems.push(`**Changes behaviour:** lists ${name}, which is not a scenario that ran`);
    else if (results.find((r) => r.name === name).status === 'unchanged') problems.push(`${name} is listed under **Changes behaviour:** and did not change`);
  }
  for (const { record } of runs) if (!record.counts) problems.push(`the ${record.role} run ${record.run} cannot count as proof: ${record.why.join('; ')}`);
  return problems;
}

// The last finished compare of a phase, whether it held or not: what a report is built from without running anything.
export const lastCompareFile = (root, phase) => ppPath(root, 'runs', `phase-${phase}-compare.json`);

// Runs the three runs and judges them. Throws only when a run could not happen at all.
export async function compare(root, args, out) {
  const o = parseRunArgs(['--ref', 'base', ...args]);
  const { manifest } = load(root, o.names);
  const phase = currentPhase(root);
  const approval = phase ? readJson(approvalFile(root, phase), null) : null;
  if (!approval) throw new SimRefusal('compare needs an approved phase: its base commit is what "before" is built from, and its scope says what should change');
  const listed = scopeList(scopeText(root, phase), SCOPE_LINES.changesBehaviour);
  const started = Date.now();
  const runs = [];
  let tree = null;
  const stop = guarded(() => tree?.remove());
  try {
    tree = addWorktree(root, approval.base ?? approval.head);
    for (const [ref, role] of [['base', 'before'], ['base', 'before again, to see what moves by itself'], ['head', 'after']]) {
      out(`--- ${role}`);
      const t0 = Date.now();
      runs.push(await runOnce(root, { ...o, ref, images: ref === 'base' ? o.images : {}, worktree: ref === 'base' ? tree : null, references: runs[0] ?? null }, out));
      out(`    ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  } finally {
    tree?.remove();
    stop();
    await checkpoint();
  }
  const names = runs[2].record.scenarios.map((s) => s.name);
  const notRun = loadScenarios(root, manifest).map((s) => s.name).filter((name) => !names.includes(name));
  const results = names.map((name) => compareScenario(name, runs, manifest.noise ?? []));
  out('--- compared');
  for (const r of results) for (const line of describe(r)) out(line);
  const problems = judge(results, listed, runs);
  const count = (s) => results.filter((r) => r.status === s).length;
  out(`${count('changed')} changed, ${count('unchanged')} unchanged, ${count('noisy')} noisy, ${count('failed')} failed, in ${Math.round((Date.now() - started) / 1000)} s`);
  out(`before: ${Object.entries(runs[0].record.images).map(([s, i]) => `${s} ${i.ref ? `is ${i.ref} (${String(i.id).slice(0, 19)}), an image supplied, not built here` : i.how}`).join('; ')}`);
  const record = { phase, runs: runs.map((r) => r.record.run), listed, ...(notRun.length ? { notRun } : {}), results: results.map((r) => ({ name: r.name, status: r.status, fields: [...r.changed, ...r.noisy].map((c) => `${c.capture}.${c.field}`), ...(r.screens ? { screens: r.screens } : {}) })), problems };
  writeJson(join(RUNS(root), `compare-${randomBytes(4).toString('hex')}.json`), record);
  writeJson(lastCompareFile(root, phase), record);
  return { phase, runs, results, problems, listed };
}

export async function simCompare(root, args, out) {
  const { problems } = await compare(root, args, out);
  if (problems.length) throw new SimRefusal(`the comparison does not hold:\n${problems.map((p) => `  ${p}`).join('\n')}`);
}
