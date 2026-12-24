import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { dockerSync, usePinnedProgram } from './docker.mjs';
import { doorSpec, projectName } from './compose.mjs';
import { ManifestError, loadManifest } from './manifest.mjs';
import { ScenarioError, checkNoiseAgainst, loadScenarios } from './scenario.mjs';
import { SimRefusal, activeFaults, composeFile, containerIds, judgeNow, markInterrupted, noteAfter, serviceOf, simUp, teardown } from './run.mjs';
import { checkpoint, on, settle } from './signals.mjs';
import { runScenario } from './steps.mjs';
import { keepCalls } from './drift.mjs';
import { BrowserFail, browserSpec, buildImage, checkFiles, imageRef, usesBrowser } from './browser.mjs';
import { keepNewest } from './evidence.mjs';
import { onlineSetup } from './online.mjs';
import { collectSecrets, makeRedactor } from '../proof/redact.mjs';
import { SECRET_KEY } from './mocks.mjs';
import { dockerIdentity } from './proof.mjs';
import { fingerprintOf } from '../../gate/io/index.ts';
import { approvalFile, changedSim, currentPhase, gitHead, ppPath, proofRequired, readJson, simDigests, simHash, sha256, writeJson } from '../project.mjs';

export const RUNS = (root) => ppPath(root, 'runs', 'sim');
export const CACHE = (root) => ppPath(root, 'cache', 'sim');
const refuse = (m) => {
  throw new SimRefusal(m);
};
const USAGE = 'usage: phaseproof sim run [--ref base|head] [--before-image <service>=<image>]... [--online] [scenario...]';

// A temporary worktree is removed on an interrupt too, last, after the containers that were built from it.
export const guarded = (cleanup) => on('worktree', cleanup);

export function parseRunArgs(args) {
  const o = { ref: 'head', images: {}, names: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--ref') {
      o.ref = args[++i];
      if (!['base', 'head'].includes(o.ref)) refuse(USAGE);
    } else if (args[i] === '--before-image') {
      const m = /^([A-Za-z0-9][A-Za-z0-9_.-]*)=([A-Za-z0-9][\w./:@-]*)$/.exec(args[++i] ?? '');
      if (!m || Object.hasOwn(o.images, m[1])) refuse(USAGE);
      o.images[m[1]] = m[2];
    } else if (args[i] === '--online') o.online = true;
    else if (args[i].startsWith('-')) refuse(USAGE);
    else o.names.push(args[i]);
  }
  if (o.online && (o.ref === 'base' || Object.keys(o.images).length)) refuse('--online runs the code as it is, with the network on. It cannot go with --ref base, --before-image or compare');
  if (Object.keys(o.images).length && o.ref !== 'base') refuse('--before-image says what the "before" run uses, so it goes with --ref base');
  return o;
}

export function addWorktree(root, base) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-base-')));
  const tree = join(dir, 'tree');
  const git = (args) => spawnSync('git', ['-c', `core.hooksPath=${join(dir, 'no-hooks')}`, ...args], { cwd: root, encoding: 'utf8', timeout: 120000 });
  const remove = () => {
    git(['worktree', 'remove', '--force', tree]);
    rmSync(dir, { recursive: true, force: true });
    git(['worktree', 'prune']);
  };
  const r = git(['worktree', 'add', '--detach', tree, base]);
  if (r.status !== 0) {
    remove();
    refuse(`git could not check out the approval's base commit ${base.slice(0, 12)} into a temporary worktree: ${(r.stderr || '').trim().split('\n').pop()}`);
  }
  return { tree, remove };
}

const within = (root, path) => {
  for (const base of new Set([resolve(root), realpathSync(root)])) {
    const rel = relative(base, resolve(path));
    if (!rel.startsWith('..') && !isAbsolute(rel)) return rel;
  }
  return null;
};

export function load(root, names = []) {
  let manifest;
  let scenarios;
  try {
    manifest = loadManifest(root);
    scenarios = loadScenarios(root, manifest);
    const noise = checkNoiseAgainst(manifest, scenarios);
    if (noise.length) throw new ScenarioError(noise.join('\n'));
  } catch (e) {
    if (e instanceof ManifestError || e instanceof ScenarioError) refuse(e.message);
    throw e;
  }
  if (!scenarios.length) refuse('sim/scenarios/ has no scenario. Write one, or copy a template from templates/scenarios/');
  const unknown = names.filter((n) => !scenarios.some((s) => s.name === n));
  if (unknown.length) refuse(`no such scenario in sim/scenarios/: ${unknown.slice(0, 3).join(', ')}. Scenarios: ${scenarios.map((s) => s.name).join(', ')}`);
  return { manifest, scenarios: names.length ? scenarios.filter((s) => names.includes(s.name)) : scenarios };
}

// What the owner signed is what runs: the docker program, its endpoint and daemon, and every file under sim/.
function holdToSignature(root, phase, approval) {
  const proof = approval.proof;
  if (!proof?.docker?.path) refuse('this phase requires proof, but its approval recorded no docker program (Docker was not found when the owner approved). The owner approves again with Docker running');
  const release = usePinnedProgram(proof.docker.path);
  const now = dockerIdentity(root);
  if (now.endpoint !== proof.docker.endpoint || now.daemonId !== proof.docker.daemonId) {
    release();
    refuse(`this phase was approved against another Docker (${proof.docker.endpoint}, daemon ${String(proof.docker.daemonId).slice(0, 12)}); this one is ${now.endpoint ?? 'not answering'}, daemon ${String(now.daemonId ?? 'unknown').slice(0, 12)}. The owner approves again`);
  }
  const moved = changedSim(root, phase);
  if (moved.length) {
    release();
    refuse(`sim/ differs from what the owner signed: ${moved.slice(0, 5).join(', ')}. The owner approves again`);
  }
  return release;
}

export const WARM_MS = 200;
export const WARM_TRIES = 20;

// A mock's Java process answers its health check before the rest of it is warm, so each is asked for another path until it is quick.
// The time is curl's own: the docker command around it takes longer than the limit by itself.
export async function warmMocks(root, manifest, compose, out) {
  for (const [api, mock] of Object.entries(manifest.mocks ?? {})) {
    const ask = [...compose, 'exec', '-T', mock.service, 'curl', '-s', '-o', '/dev/null', '-w', '%{time_total}', '--max-time', '5', `http://localhost:${mock.port}/`];
    let quick = false;
    for (let tries = 0; !quick && tries < WARM_TRIES; tries++) {
      await checkpoint();
      const r = dockerSync(root, ask, { timeout: 10000 });
      const seconds = Number(r.stdout);
      // A refused connection fails in no time, and no output reads as 0: neither is an answer.
      quick = r.status === 0 && seconds > 0 && seconds * 1000 < WARM_MS;
    }
    if (!quick) out(`mock ${api}: still slow after ${WARM_TRIES} warm-up requests. The run goes on, and the first scenario may fail because of it`);
  }
}

function imageIds(root, supplied) {
  const out = {};
  for (const [service, image] of Object.entries(supplied)) {
    const r = dockerSync(root, ['image', 'inspect', '--format', '{{.Id}}', image]);
    if (r.status !== 0 || !r.stdout.trim()) refuse(`the image ${image} for ${service} is not present locally. phaseproof does not pull it: pull or build it first`);
    out[service] = r.stdout.trim();
  }
  return out;
}

export async function runOnce(root, o, out) {
  const { manifest, scenarios } = load(root, o.names);
  const online = o.online ?? null;
  const phase = currentPhase(root);
  const approval = phase ? readJson(approvalFile(root, phase), null) : null;
  const base = approval?.base ?? approval?.head ?? null;
  const required = Boolean(phase) && proofRequired(root, phase);
  if (o.ref === 'base' && !base) refuse('this phase has no approval yet, so it has no base commit: only --ref head can run');
  if (!approval) out('this phase is not approved yet, so this runs the code as it is (--ref head) and cannot count as proof');
  const project = projectName(root);
  const release = required && approval?.proof && !online ? holdToSignature(root, phase, approval) : () => {};
  const stuck = activeFaults(root);
  if (stuck.length) {
    release();
    refuse(`a fault is still active from an earlier run (${stuck.map((f) => `${f.action} ${f.service ?? f.api}`).join(', ')}). Run phaseproof sim down to clear it, then run this again`);
  }
  if (containerIds(root, project).length) {
    release();
    refuse(`a simulation of this project already exists (compose project ${project}). Run phaseproof sim down first`);
  }
  const tag = online ? 'online' : o.ref === 'base' ? 'before' : 'after';
  const runId = `phase-${phase ?? 'none'}-${tag}-${randomBytes(4).toString('hex')}`;
  let own = null;
  let ctx = null;
  const undo = [
    on('keys', () => rmSync(composeFile(root), { force: true })),
    on('faults', () => ctx?.faults?.undoAll('interrupt')),
    on('stamp', () => markInterrupted(root, runId)),
    on('teardown', () => (teardown(root, project), containerIds(root, project).length)),
    on('worktree', () => own?.remove()),
  ];
  const stopGuard = () => undo.forEach((f) => f());
  try {
    const supplied = imageIds(root, o.images);
    const useTree = o.ref === 'base';
    let tree = null;
    if (useTree) {
      if (!o.worktree) own = addWorktree(root, base);
      tree = (o.worktree ?? own).tree;
    }
    const fp = () => fingerprintOf(tree ?? root, phase ?? '00', { kind: 'code', base: tree ? base : (base ?? gitHead(root)) });
    const simNow = () => simHash(simDigests(root));
    const before = { code: fp(), sim: simNow() };
    const built = {};
    const rewrite = (model) => {
      for (const [name, svc] of Object.entries(model.services ?? {})) {
        if (supplied[name]) {
          if (!svc.build) refuse(`${name} is not built from the repo, so there is no before image to supply for it`);
          delete svc.build;
          svc.image = supplied[name];
          svc.pull_policy = 'never';
          built[name] = { how: 'image supplied, not built here', ref: o.images[name] };
        } else if (svc.build) {
          if (tree) {
            const rel = within(root, svc.build.context);
            if (rel === null) refuse(`the build context of ${name} is outside the project, so it cannot be checked out at the base commit`);
            svc.build.context = join(tree, rel);
          }
          svc.image = `${project}-${tag}-${name}`.toLowerCase();
          built[name] = { how: tree ? `built here from the base commit ${base.slice(0, 12)}` : 'built here from the code as it is' };
        }
      }
      for (const name of Object.keys(supplied)) if (!model.services?.[name]) refuse(`${name} is not a service of this simulation, so there is no before image to supply for it`);
    };
    const spec = browserSpec(manifest);
    const wantsBrowser = Boolean(spec) && usesBrowser(scenarios);
    let browserImage = null;
    if (wantsBrowser && spec.mode === 'container') {
      try {
        checkFiles(root, spec);
        out(`building the browser image from ${imageRef(spec.version).split('@')[0]} and sim/browser/package-lock.json (the network is on until the simulation is sealed)`);
        browserImage = await settle(buildImage(root, spec, project));
      } catch (e) {
        if (e instanceof BrowserFail) refuse(e.message);
        throw e;
      }
    }
    out(online ? 'building and starting the simulation with the network on' : `building and starting the ${tag} simulation${useTree ? ` from the base commit ${base.slice(0, 12)}` : ''} (images are built with the network on, then it is sealed)`);
    const up = await settle(simUp(root, () => {}, { run: runId, rewrite: (model) => {
      rewrite(model);
      online?.rewrite(model);
    }, online: Boolean(online) }));
    const secrets = new Set(Object.entries(up.rendered.services).flatMap(([, s]) => Object.entries(s.environment ?? {}).filter(([k, v]) => SECRET_KEY.test(k) && typeof v === 'string' && v.length >= 6).map(([, v]) => v)));
    ctx = { root, manifest, online: Boolean(online), file: up.file, door: up.door, secrets: [...secrets], dir: join(CACHE(root), runId), evidence: [], refs: o.references ?? null, browser: wantsBrowser ? { spec, image: browserImage, runs: 0 } : null };
    ctx.hide = makeRedactor(collectSecrets(root, { manifest, scenarios: scenarios.map((s) => s.scenario) }).secrets).text;
    mkdirSync(ctx.dir, { recursive: true });
    const compose = ['compose', '-p', project, '--project-directory', root, '-f', up.file];
    // Ahead of the loop that empties each mock's journal, so a warm-up is never listed as a call the app made.
    if (!online) await settle(warmMocks(root, manifest, compose, out));
    const results = [];
    for (const { name, file, scenario } of scenarios) {
      out(`scenario ${name}: ${scenario.title}`);
      for (const [api, mock] of Object.entries(manifest.mocks ?? {})) {
        const cleared = dockerSync(root, [...compose, 'exec', '-T', mock.service, 'curl', '-s', '-f', '-X', 'DELETE', `http://localhost:${mock.port}/__admin/requests`]);
        if (cleared.status !== 0) out(`mock ${api}: its list of calls could not be cleared, so ${name} may count earlier ones`);
      }
      const result = await settle(runScenario(ctx, name, scenario, out));
      const calls = keepCalls(ctx, name);
      // Kept beside what the steps saw, so a report shows the scenario as it ran and not as the file reads later.
      const text = `${JSON.stringify(scenario)}\n`;
      mkdirSync(join(ctx.dir, name), { recursive: true });
      writeFileSync(join(ctx.dir, name, 'scenario.json'), text);
      results.push({ file, def: sha256(text), ...result, ...(Object.keys(calls).length ? { calls } : {}) });
    }
    noteAfter(root, project);
    const end = judgeNow(root, project, doorSpec(manifest.door));
    const images = Object.fromEntries(Object.entries(built).map(([service, how]) => [service, { ...how, id: end.raw.find((c) => serviceOf(c) === service)?.Image ?? null }]));
    const after = { code: fp(), sim: simNow() };
    const used = Object.fromEntries(end.raw.map((c) => [serviceOf(c), { image: c.Config?.Image ?? null, id: c.Image ?? null }]));
    const signed = Boolean(required && approval?.proof) && !online;
    const why = [];
    if (before.code === null || after.code === null) why.push('git could not list the code, so this run is not tied to it');
    if (before.code !== after.code) why.push('code changed during the run');
    if (wantsBrowser && spec.mode === 'host') why.push('browser not sealed: a browser step ran on the host, which can reach anything this machine can');
    if (online) why.push('this run had the network on: it is not sealed, so it is never proof');
    else if (!end.sealed) why.push('the simulation was not sealed when the run ended');
    if (before.sim !== after.sim || (signed && changedSim(root, phase).length)) why.push('sim/ changed during the run');
    if (required && !signed && !online) why.push('this phase requires proof and sim/ is not signed yet');
    if (!approval) why.push('this phase is not approved yet');
    const record = {
      at: new Date().toISOString(), phase, run: runId, ref: o.ref, role: tag, ...(online ? { online: { addresses: online.addresses } } : {}), commit: gitHead(root), base: o.ref === 'base' ? base : null, project,
      note: o.ref === 'base' ? 'ran the old code with the current compose files and the current sim/' : undefined,
      fingerprint: { before: before.code, after: after.code },
      seal: online ? { start: { sealed: false, probe: null }, end: { sealed: false, reasons: ['the network was on for this run'] } } : { start: { sealed: true, probe: up.probe }, end: { sealed: end.sealed, reasons: end.reasons.map((r) => r.reason) } },
      sim: { before: before.sim, after: after.sim, signed }, images, used, scenarios: results,
      ...(ctx.browser ? { browser: spec.mode === 'host' ? { mode: 'host', sealed: false, note: 'browser not sealed' } : { mode: 'container', sealed: true, playwright: spec.version, image: browserImage.ref, imageId: browserImage.id } } : {}),
      ...(ctx.evidence.length ? { evidence: ctx.evidence } : {}),
      counts: why.length === 0, why,
    };
    writeJson(join(RUNS(root), `${runId}.json`), record);
    if (ctx.evidence.length) keepNewest(root, phase ?? 'none', runId, CACHE(root), o.references ? [o.references.record.run] : []);
    return { record, dir: ctx.dir };
  } finally {
    await checkpoint();
    try {
      teardown(root, project);
    } finally {
      own?.remove();
    }
    await checkpoint();
    stopGuard();
    release();
    await checkpoint();
  }
}

export function summary(record, out) {
  const steps = record.scenarios.flatMap((s) => s.steps);
  const failed = record.scenarios.filter((s) => !s.ok).map((s) => s.name);
  out(`sim run (${record.role}): ${record.scenarios.length} scenario${record.scenarios.length === 1 ? '' : 's'}, ${steps.length} steps, ${failed.length ? `FAILED: ${failed.join(', ')}` : 'all ok'}`);
  out(record.online ? 'network: ON, not sealed. This run is never proof.' : `seal: ${record.seal.start.sealed ? 'sealed at the start' : 'not sealed at the start'}, ${record.seal.end.sealed ? 'sealed at the end' : 'NOT sealed at the end'}`);
  if (record.browser) out(record.browser.sealed ? `browser: in a container on the sealed network (Playwright ${record.browser.playwright}, image ${String(record.browser.imageId).slice(0, 19)})` : 'browser: NOT sealed (it ran on this machine). This run is never proof.');
  if (record.evidence) {
    const n = (kind) => record.evidence.filter((e) => e.kind === kind).length;
    out(`evidence: ${n('video')} video${n('video') === 1 ? '' : 's'}, ${n('screenshot')} screenshot${n('screenshot') === 1 ? '' : 's'}${n('trace') ? `, ${n('trace')} trace${n('trace') === 1 ? '' : 's'}` : ''} in .phaseproof/cache/sim/${record.run}/evidence/${record.evidence.some((e) => e.large) ? ' (a video over 50 MB is kept but is not for embedding)' : ''}`);
  }
  for (const [service, image] of Object.entries(record.images)) out(`image ${service}: ${image.how}${image.ref ? ` (${image.ref})` : ''} ${String(image.id).slice(0, 19)}`);
  out(record.online ? `record: .phaseproof/runs/sim/${record.run}.json, not sealed, not proof (addresses called: ${Object.values(record.online.addresses).join(', ')})` : record.counts ? `record: .phaseproof/runs/sim/${record.run}.json, code and seal unchanged during the run` : `record: .phaseproof/runs/sim/${record.run}.json, CANNOT COUNT AS PROOF: ${record.why.join('; ')}`);
  return failed.length === 0 && (record.counts || Boolean(record.online));
}

export async function simRun(root, args, out, io = {}) {
  const o = parseRunArgs(args);
  if (o.online) o.online = await onlineSetup(root, out, io);
  const { record } = await runOnce(root, o, out);
  if (!summary(record, out)) refuse(record.scenarios.some((s) => !s.ok) ? 'a scenario failed' : 'this run cannot count as proof');
}
