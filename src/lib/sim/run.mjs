import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DockerError, dockerRun, dockerSync, tail } from './docker.mjs';
import { PROBE_IMAGE, composeArgs, doorSpec, probeName, projectFilter, projectName, renderedArgs, sealedNetwork } from './compose.mjs';
import { DOOR, ManifestError, loadManifest } from './manifest.mjs';
import { judgeSeal, probeProblems, reasonText, runProbe } from './seal.mjs';
import { archIssues } from './env.mjs';
import { checkpoint, on, settle } from './signals.mjs';
import { parseJournal } from './mocks.mjs';
import { currentPhase, ensureLine, ppPath, readJson, writeJson } from '../project.mjs';

export class SimRefusal extends Error {}
export const WARNING = 'with the network on, these containers can reach anything this machine can';
const refuse = (m) => {
  throw new SimRefusal(m);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const serviceOf = (c) => c.Config?.Labels?.['com.docker.compose.service'] ?? '';
const recordFile = (root) => ppPath(root, 'runs', `phase-${currentPhase(root)}-sim.json`);
// The compose model Docker filled in from the environment: with --online it holds the owner's real keys.
export const composeFile = (root) => ppPath(root, 'cache', `phase-${currentPhase(root)}-sim.compose.json`);
// Only the record this run wrote: an interrupt before it is written must not mark the run before.
export function markInterrupted(root, run) {
  const file = recordFile(root);
  const saved = readJson(file, null);
  if (saved && run && saved.run === run) writeJson(file, { ...saved, interrupted: new Date().toISOString() });
}
export const faultFile = (root) => ppPath(root, 'runs', 'sim-faults.json');
export const activeFaults = (root) => {
  const list = readJson(faultFile(root), []);
  return Array.isArray(list) ? list : [];
};
const faultText = (f) => `${f.action} ${f.service ?? `the ${f.api} mock`} (since ${f.since}, scenario ${f.scenario || 'none'})`;

function load(root) {
  try {
    return loadManifest(root);
  } catch (e) {
    if (e instanceof ManifestError) refuse(e.message);
    throw e;
  }
}

// A docker call that did not finish (killed, daemon not answering) is an error and is tried once more: its empty output never means "nothing there".
function must(root, args) {
  let r;
  for (let i = 0; i < 2; i++) {
    r = dockerSync(root, args);
    if (r.status === 0) return r;
  }
  throw new DockerError(`docker ${args.slice(0, 2).join(' ')} did not finish (exit ${r.status}): ${tail(r.stderr, 2)}`);
}
export const containerIds = (root, project) => must(root, ['ps', '-a', '-q', '--filter', projectFilter(project)]).stdout.split('\n').filter(Boolean);
export const inspect = (root, list) => (list.length ? JSON.parse(must(root, ['inspect', ...list]).stdout || '[]') : []);

function networkOf(root, project) {
  const r = dockerSync(root, ['network', 'inspect', sealedNetwork(project)]);
  if (r.status !== 0) {
    if (/no such network|network .* not found/i.test(r.stderr)) return null;
    return JSON.parse(must(root, ['network', 'inspect', sealedNetwork(project)]).stdout)[0];
  }
  return JSON.parse(r.stdout)[0];
}

export function judgeNow(root, project, door) {
  const containers = inspect(root, containerIds(root, project));
  const names = [...new Set(containers.flatMap((c) => (c.Mounts ?? []).filter((m) => m.Type === 'volume').map((m) => m.Name)))];
  const volumes = {};
  if (names.length) for (const v of JSON.parse(must(root, ['volume', 'inspect', ...names]).stdout || '[]')) volumes[v.Name] = v;
  const images = {};
  for (const id of new Set(containers.map((c) => c.Image).filter(Boolean))) {
    try {
      images[id] = JSON.parse(dockerSync(root, ['image', 'inspect', id]).stdout || '[]')[0];
    } catch {
      // an image that cannot be read is judged as having no digest, so the door is refused
    }
  }
  return { raw: containers, ...judgeSeal({ containers, network: networkOf(root, project), project, door, root, images, volumes }) };
}

export function teardown(root, project) {
  dockerSync(root, ['rm', '-f', '-v', probeName(project)]);
  rmSync(faultFile(root), { force: true });
  rmSync(composeFile(root), { force: true });
  const each = (list, rm) => {
    const found = must(root, [...list, '-q', '--filter', projectFilter(project)]).stdout.split('\n').filter(Boolean);
    if (found.length) dockerSync(root, [...rm, ...found]);
    return found.length;
  };
  const containers = each(['ps', '-a'], ['rm', '-f', '-v']);
  const networks = each(['network', 'ls'], ['network', 'rm']);
  const volumes = each(['volume', 'ls'], ['volume', 'rm']);
  return { containers, networks, volumes };
}

// What the run left behind, saved before it tears the simulation down, so sim status can say the system ended whole.
export function noteAfter(root, project) {
  const services = inspect(root, containerIds(root, project)).map((c) => ({ service: serviceOf(c), state: c.State?.Status, health: c.State?.Health?.Status ?? null }));
  const after = { at: new Date().toISOString(), services, faults: activeFaults(root).length };
  writeJson(recordFile(root), { ...readJson(recordFile(root), {}), after });
  return after;
}

const wholeText = (a) => {
  const bad = a.services.filter((s) => (s.health ?? s.state) !== 'healthy' && !(s.state === 'exited' && s.health === null));
  return `at the end of the last run: ${a.services.length} services, ${bad.length ? `NOT healthy: ${bad.map((s) => `${s.service} (${s.health ?? s.state})`).join(', ')}` : 'all healthy'}; ${a.faults ? `${a.faults} faults still active` : 'no active faults'}`;
};

export function simDown(root, out) {
  const project = projectName(root);
  try {
    const n = teardown(root, project);
    const left = containerIds(root, project).length;
    if (left) refuse(`${left} container${left === 1 ? '' : 's'} of ${project} could not be removed. Look at docker ps -a --filter ${projectFilter(project)}`);
    out(`sim down: removed ${n.containers} container${n.containers === 1 ? '' : 's'}, ${n.networks} network${n.networks === 1 ? '' : 's'} and ${n.volumes} volume${n.volumes === 1 ? '' : 's'} of ${project}`);
  } catch (e) {
    if (e instanceof DockerError) refuse(e.message);
    throw e;
  }
}

function readiness(manifest, containers) {
  const by = new Map(containers.map((c) => [serviceOf(c), c]));
  let fatal = null;
  let waiting = null;
  const all = [...Object.entries(manifest.services).map(([s, v]) => [s, v.health]), [DOOR, 'healthcheck']];
  for (const [service, health] of all) {
    const c = by.get(service);
    const st = c?.State ?? {};
    const stop = (why) => (fatal ??= { service, why, id: c?.Id });
    if (!c) stop('was not created by docker compose');
    else if (health === 'exit0') {
      if (st.Status === 'exited' && st.ExitCode !== 0) stop(`exited with code ${st.ExitCode}`);
      else if (st.Status !== 'exited') waiting ??= { service, state: st.Status, id: c.Id };
    } else if (st.Status === 'exited' || st.Status === 'dead') stop(`stopped with exit code ${st.ExitCode}`);
    else if (!st.Health) {
      if (st.Status === 'running') stop('has no health check in its compose definition, but sim.json says it has one');
      else waiting ??= { service, state: st.Status, id: c.Id };
    } else if (st.Health.Status !== 'healthy') waiting ??= { service, state: st.Health.Status, id: c.Id };
  }
  return { fatal, waiting };
}

// opts.rewrite(model) may change the rendered compose model (image names, build contexts) before anything is created.
export async function simUp(root, out, opts = {}) {
  const manifest = load(root);
  const project = projectName(root);
  try {
    const daemon = dockerSync(root, ['version', '--format', '{{.Server.Version}}'], { timeout: 30000 });
    if (daemon.status !== 0) refuse('Docker is installed but the daemon is not answering. Start Docker Desktop or the docker service, then run this again');
  } catch (e) {
    if (e instanceof DockerError) refuse(e.message);
    throw e;
  }
  if (containerIds(root, project).length) refuse(`a simulation of this project already exists (compose project ${project}). Run phaseproof sim down first`);
  rmSync(composeFile(root), { force: true });

  const run = opts.run ?? `up-${randomBytes(4).toString('hex')}`;
  const record = { run, phase: currentPhase(root), project, at: new Date().toISOString(), sealed: false, network: sealedNetwork(project), containers: [], reasons: [], probe: null };
  writeJson(recordFile(root), record);
  const door = doorSpec(manifest.door);
  const seconds = Math.round((manifest.timeoutSeconds ?? 120));
  const t0 = Date.now();
  const abort = new AbortController();
  const undo = [
    on('keys', () => rmSync(composeFile(root), { force: true })),
    on('abort', () => abort.abort()),
    on('stamp', () => markInterrupted(root, run)),
    on('teardown', () => (teardown(root, project), containerIds(root, project).length)),
  ];
  const stop = () => undo.forEach((f) => f());
  const fail = (message) => {
    abort.abort();
    const n = teardown(root, project);
    const left = containerIds(root, project).length;
    writeJson(recordFile(root), { ...record, reasons: record.reasons.length ? record.reasons : [message] });
    refuse(`${message}\n${left ? `${left} containers could not be removed. Run phaseproof sim down.` : `Everything was removed (${n.containers} containers, ${n.networks} networks, ${n.volumes} volumes).`}`);
  };
  try {
    if (dockerSync(root, ['image', 'inspect', PROBE_IMAGE]).status !== 0) {
      out(`pulling ${PROBE_IMAGE} (the network is on until the containers are created)`);
      const pulled = await settle(dockerRun(root, ['pull', PROBE_IMAGE]));
      if (pulled.status !== 0) fail(`could not pull ${PROBE_IMAGE}: ${tail(pulled.stderr, 3)}`);
    }
    const model = await settle(dockerRun(root, composeArgs(root, manifest, 'config', '--format', 'json'), { signal: abort.signal }));
    if (model.status !== 0) fail(`docker compose could not read the compose files:\n${tail(model.stderr, 10)}`);
    const rendered = JSON.parse(model.stdout);
    if (rendered.services?.[DOOR]?.build) fail('the door has a build section in the compose files, so it would be an image built here and not the pinned one. Remove it from the overlay or the project compose file');
    opts.rewrite?.(rendered);
    for (const [name, service] of Object.entries(rendered.services ?? {})) if (name !== DOOR) delete service.ports;
    const file = composeFile(root);
    ensureLine(ppPath(root, '.gitignore'), 'cache/');
    mkdirSync(dirname(file), { recursive: true });
    rmSync(file, { force: true });
    writeFileSync(file, `${JSON.stringify(rendered)}\n`, { mode: 0o600 });
    out('creating the containers: images are pulled and built now, with the network on, and nothing runs yet');
    const created = await settle(dockerRun(root, renderedArgs(root, file, 'create', '--build'), { timeout: 900000, signal: abort.signal }));
    if (created.status !== 0) fail(`docker compose could not create the simulation:\n${tail(created.stderr, 15)}`);

    const seal = judgeNow(root, project, door);
    record.created = seal.sealed ? seal.containers.length : 0;
    record.containers = seal.containers;
    record.reasons = seal.reasons.map(reasonText);
    if (!seal.sealed && !opts.online) fail(`not sealed, and nothing was started:\n${record.reasons.map((r) => `  ${r}`).join('\n')}`);
    if (opts.online) record.reasons = ['the network is on (--online), so this simulation is not sealed'];
    else out(`inspected ${seal.containers.length} containers before starting: every field checked against what phaseproof allows`);
    for (const text of archIssues(root, seal.raw.map((c) => c.Config?.Image).filter(Boolean))) out(`warning: ${text}`);

    let started = null;
    dockerRun(root, renderedArgs(root, file, 'start'), { timeout: seconds * 1000, signal: abort.signal }).then((r) => (started = r));
    const deadline = Date.now() + seconds * 1000;
    let last = '';
    for (;;) {
      const { fatal, waiting } = readiness(manifest, inspect(root, containerIds(root, project)));
      let problem = fatal;
      if (!problem && started?.status) problem = { service: waiting?.service ?? 'the simulation', why: `could not be started: ${tail(started.stderr, 5)}`, id: waiting?.id };
      if (!problem && waiting && Date.now() > deadline) problem = { service: waiting.service, why: `was still ${waiting.state} after ${seconds} seconds`, id: waiting.id };
      if (problem) {
        const logs = problem.id ? dockerSync(root, ['logs', '--tail', '20', problem.id]) : { stdout: '', stderr: '' };
        fail(`service ${problem.service} ${problem.why}.\nlast 20 log lines of ${problem.service}:\n${tail(`${logs.stdout}\n${logs.stderr}`, 20)}`);
      }
      if (!waiting) break;
      const line = `waiting on ${waiting.service} (${waiting.state})`;
      if (line !== last) out(line);
      last = line;
      await settle(sleep(1000));
    }

    const live = inspect(root, containerIds(root, project));
    const doorBox = live.find((c) => serviceOf(c) === DOOR);
    const hostOf = (port) => doorBox?.NetworkSettings?.Ports?.[`${port}/tcp`]?.[0]?.HostPort;
    if (!hostOf(door.ports[0])) fail('the door has no published port, so the host has no way in');
    if (!opts.online) {
      const probe = await settle(runProbe(root, { project, hostPort: hostOf(door.ports[0]), doorPort: door.ports[0] }));
      record.probe = probe.results;
      const leaks = probeProblems(probe);
      if (leaks.length) fail(`not sealed: ${leaks.join('; ')}.`);
      const again = judgeNow(root, project, door);
      record.inspections = { beforeStart: record.created, afterHealthy: again.sealed ? again.containers.length : 0 };
      if (!again.sealed) fail(`not sealed after the services were healthy (something changed while they started):\n${again.reasons.map((r) => `  ${reasonText(r)}`).join('\n')}`);
      record.sealed = true;
      record.reasons = [];
    }
    writeJson(recordFile(root), record);
    out(`sim up: ${live.length} containers running, ${Object.keys(manifest.services).length} services healthy in ${Math.round((Date.now() - t0) / 1000)} s`);
    out(opts.online ? `network: ON. ${WARNING}` : 'network: sealed (every container inspected before it started; probe: https, dns, host, door all blocked)');
    for (const [service, port] of Object.entries(manifest.door)) out(`door: ${service} http://127.0.0.1:${hostOf(port)}`);
    return { project, file, rendered, manifest, door: Object.fromEntries(Object.entries(manifest.door).map(([service, port]) => [service, hostOf(port)])), probe: record.probe };
  } catch (e) {
    await checkpoint();
    if (e instanceof DockerError) fail(e.message);
    if (!(e instanceof SimRefusal)) teardown(root, project);
    throw e;
  } finally {
    await checkpoint();
    stop();
    await checkpoint();
  }
}

export async function simStatus(root, args, out) {
  const manifest = load(root);
  const project = projectName(root);
  const calls = args[0] === '--calls' ? args[1] : null;
  if (args.length && (args[0] !== '--calls' || !calls || args.length > 2)) refuse('usage: phaseproof sim status [--calls <api>]');
  const live = inspect(root, containerIds(root, project));
  const saved = readJson(recordFile(root), null);
  const active = activeFaults(root);
  if (active.length) out(`ACTIVE FAULTS (a run was cut off before it could undo them; phaseproof sim down clears them):\n${active.map((f) => `  ${faultText(f)}`).join('\n')}`);
  if (!live.length) {
    if (existsSync(composeFile(root))) out('a compose model from an earlier run is still on disk (for an online run it holds the keys your environment gave the app); phaseproof sim down removes it');
    out(`no simulation is running (compose project ${project})`);
    out(saved?.interrupted ? `last run: interrupted at ${saved.interrupted}, before it finished; what it left was removed` : saved ? `last run: ${saved.sealed ? 'sealed' : 'not sealed'} at ${saved.at}${saved.reasons?.length ? `: ${saved.reasons.join('; ')}` : ''}` : 'no run is recorded');
    if (saved?.after) out(wholeText(saved.after));
    if (calls) refuse(`the mock for ${calls} is not running`);
    return;
  }
  out(`compose project ${project}`);
  for (const c of live) out(`  ${serviceOf(c).padEnd(16)} ${c.State?.Status}${c.State?.Health ? ` (${c.State.Health.Status})` : c.State?.Status === 'exited' ? ` (exit ${c.State.ExitCode})` : ''}`);
  const seal = judgeNow(root, project, doorSpec(manifest.door));
  if (seal.sealed && saved?.sealed) out(`network: sealed (checked ${saved.at}, probe ${Object.values(saved.probe ?? {}).length ? 'passed' : 'not recorded'})`);
  else out(`network: not sealed${seal.sealed ? ': no passing seal check is recorded for this run' : `: ${seal.reasons.map(reasonText).join('; ')}`}`);
  if (!active.length) out('faults: none active');
  if (!calls) return;
  const mock = manifest.mocks?.[calls];
  const box = mock && live.find((c) => serviceOf(c) === mock.service);
  if (!box) refuse(`${calls} is not a mocked API of this simulation (mocks: ${Object.keys(manifest.mocks ?? {}).join(', ') || 'none'}), or its container is not running`);
  const r = dockerSync(root, ['exec', box.Id, 'curl', '-s', `http://localhost:${mock.port}/__admin/requests`]);
  let seen;
  try {
    seen = parseJournal(r.stdout);
  } catch {
    refuse(`the ${calls} mock did not return its request journal (${tail(r.stderr || r.stdout, 2)})`);
  }
  out(`${calls}: ${seen.length} request${seen.length === 1 ? '' : 's'}`);
  for (const s of seen) out(`  ${s.method} ${s.url} -> ${s.status}`);
}
