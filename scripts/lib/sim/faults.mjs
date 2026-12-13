import { randomUUID } from 'node:crypto';
import { dockerSync, tail } from './docker.mjs';
import { doorSpec, projectFilter, projectName, sealedNetwork } from './compose.mjs';
import { inspect, judgeNow, faultFile } from './run.mjs';
import { reasonText } from './seal.mjs';
import { writeJson } from '../project.mjs';

export class FaultError extends Error {
  constructor(why, message) {
    super(message);
    this.why = why;
  }
}

export const SERVICE_ACTIONS = ['stop', 'start', 'pause', 'resume', 'disconnect', 'connect'];
export const MOCK_ACTIONS = ['slow', 'error', 'drop', 'restore'];
// What each action that starts a fault is undone by, and the other way round.
const UNDO = { stop: 'start', pause: 'resume', disconnect: 'connect' };
const STARTS = Object.fromEntries(Object.entries(UNDO).map(([a, b]) => [b, a]));
// stop is a kill: the process dies at once with no chance to step down, which is what a crashed machine does.
const DOCKER = { stop: (id) => ['kill', id], start: (id) => ['start', id], pause: (id) => ['pause', id], resume: (id) => ['unpause', id] };
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const when = () => new Date().toISOString();

// ctx: root, manifest, online. One per run; the scenario being played is set on it as faults.scenario.
export function createFaults(ctx) {
  const project = projectName(ctx.root);
  const net = sealedNetwork(project);
  const active = [];
  const log = [];
  const docker = (...args) => dockerSync(ctx.root, args);
  const save = () => writeJson(faultFile(ctx.root), active);

  const containerOf = (service) => {
    const ids = docker('ps', '-a', '-q', '--filter', projectFilter(project), '--filter', `label=com.docker.compose.service=${service}`).stdout.split('\n').filter(Boolean);
    return ids.length === 1 ? ids[0] : null;
  };
  const mockOf = (api) => {
    const mock = ctx.manifest.mocks?.[api];
    const id = mock && containerOf(mock.service);
    if (!id) throw new FaultError('mock', `the ${api} mock is not running`);
    return { id, port: mock.port };
  };
  const admin = (api, method, path, body) => {
    const { id, port } = mockOf(api);
    const r = docker('exec', id, 'curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '-X', method, ...(body ? ['-H', 'Content-Type: application/json', '-d', JSON.stringify(body)] : []), `http://localhost:${port}/__admin/${path}`);
    return r.status === 0 ? r.stdout.trim() : `curl exit ${r.status}: ${tail(r.stderr, 1)}`;
  };

  const connect = (service, id, aliases) => {
    const r = docker('network', 'connect', ...aliases.flatMap((a) => ['--alias', a]), net, id);
    if (r.status !== 0) return `docker could not connect ${service} to the sealed network: ${tail(r.stderr, 2)}`;
    const box = inspect(ctx.root, [id])[0];
    const nets = Object.keys(box?.NetworkSettings?.Networks ?? {});
    if (nets.length !== 1 || nets[0] !== net) return `${service} is attached to ${nets.join(', ') || 'no network'} after it was reconnected, not to the sealed network alone`;
    if (!box.NetworkSettings.Networks[net].Aliases?.includes(service)) return `${service} no longer answers to its name on the sealed network after it was reconnected, so the other services would not find it`;
    const seal = judgeNow(ctx.root, project, doorSpec(ctx.manifest.door));
    return seal.sealed ? null : `the simulation is not sealed after ${service} was reconnected: ${seal.reasons.map(reasonText).join('; ')}`;
  };

  // Returns the reason it could not be undone, or null. A container that no longer exists has nothing left to undo.
  const undoOne = (f) => {
    if (f.mapping) {
      const code = admin(f.api, 'DELETE', `mappings/${f.mapping}`);
      return code === '200' || code === '404' ? null : `the ${f.api} mock did not remove the fault (answered ${code})`;
    }
    const id = containerOf(f.service);
    if (!id) return null;
    if (f.action === 'disconnect') return connect(f.service, id, f.aliases);
    const r = docker(...DOCKER[UNDO[f.action]](id));
    return r.status === 0 ? null : `docker could not ${UNDO[f.action]} ${f.service}: ${tail(r.stderr, 2)}`;
  };

  const ended = (f, by) => {
    active.splice(active.indexOf(f), 1);
    save();
    Object.assign(log.find((l) => l.id === f.id), { endedAt: when(), endedBy: by });
  };
  const begin = (f) => {
    const entry = { ...f, id: randomUUID(), since: when(), scenario: faults.scenario };
    active.push(entry);
    log.push({ id: entry.id, scenario: entry.scenario, action: entry.action, target: entry.service ?? entry.api, startedAt: entry.since, endedAt: null, endedBy: null });
    save();
    return entry;
  };
  const fail = (f, why, message) => {
    active.splice(active.indexOf(f), 1);
    log.splice(log.findIndex((l) => l.id === f.id), 1);
    save();
    throw new FaultError(why, message);
  };

  function onService(step) {
    const service = String(step.service).trim();
    if (!Object.hasOwn(ctx.manifest.services, service)) throw new FaultError('service', `${service.slice(0, 60)} is not a service of this simulation`);
    const id = containerOf(service);
    if (!id) throw new FaultError('service', `${service} has no container`);
    const was = active.find((f) => f.service === service);
    if (STARTS[step.action]) {
      if (was?.action !== STARTS[step.action]) throw new FaultError('order', `${step.action} undoes a ${STARTS[step.action]} of the same service made earlier in this run, and there is none`);
      const bad = undoOne(was);
      if (bad) throw new FaultError('undo', bad);
      ended(was, 'step');
      return { action: step.action, service };
    }
    if (was) throw new FaultError('order', `${service} already has a ${was.action} fault active`);
    const f = begin({ action: step.action, service, ...(step.action === 'disconnect' ? { aliases: aliasesOf(id) } : {}) });
    const r = step.action === 'disconnect' ? docker('network', 'disconnect', net, id) : docker(...DOCKER[step.action](id));
    if (r.status !== 0) fail(f, 'docker', `docker could not ${step.action} ${service}: ${tail(r.stderr, 2)}`);
    return { action: step.action, service };
  }

  function aliasesOf(id) {
    const box = inspect(ctx.root, [id])[0];
    const mine = box?.NetworkSettings?.Networks?.[net]?.Aliases ?? [];
    return [...new Set(mine.filter((a) => a !== id.slice(0, 12)))];
  }

  function onMock(step) {
    if (step.action === 'restore') {
      for (const f of active.filter((a) => a.api === step.api).reverse()) {
        const bad = undoOne(f);
        if (bad) throw new FaultError('undo', bad);
        ended(f, 'step');
      }
      return { action: 'restore', api: step.api };
    }
    const response = { slow: { status: step.status ?? 200, fixedDelayMilliseconds: step.ms, ...(step.json ? { headers: { 'Content-Type': 'application/json' }, jsonBody: step.json } : {}) }, error: { status: step.status }, drop: { fault: 'CONNECTION_RESET_BY_PEER' } }[step.action];
    const f = begin({ action: step.action, api: step.api, mapping: randomUUID() });
    const mapping = { id: f.mapping, priority: 1, request: { urlPathPattern: `${escape(step.path)}(/.*)?`, ...(step.method ? { method: step.method } : {}) }, response };
    const code = admin(step.api, 'POST', 'mappings', mapping);
    if (code !== '201') fail(f, 'mock', `the ${step.api} mock did not accept the fault (answered ${code})`);
    return { action: step.action, api: step.api, path: step.path };
  }

  const faults = {
    scenario: '',
    log,
    active: () => active.map((f) => ({ ...f })),
    apply(step) {
      if (ctx.online) throw new FaultError('online', 'a fault does not run with the network on: the containers are not sealed and the mocks are not in use');
      return step.service !== undefined ? onService(step) : onMock(step);
    },
    // In reverse order. Returns what could not be undone; those stay active until sim down.
    undoAll(by) {
      const left = [];
      for (const f of [...active].reverse()) {
        const bad = undoOne(f);
        if (bad) left.push(bad);
        else ended(f, by);
      }
      return left;
    },
  };
  return faults;
}
