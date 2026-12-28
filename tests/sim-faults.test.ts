import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { put, tempProject, range, waitFor } from './helpers';
import { clone, fakeDocker } from './sim-fake';
import { scenario, simRig } from './sim-run-fake';
import { FaultError } from '../src/sim';
import { benchOf } from './bench';
import { createFaults, keepCalls, playScenario } from './sim-calls';
import { LIMITS, checkScenario } from '../src/sim';
import { loadScenarios } from '../src/sim/io';
import { doorSpec } from '../src/sim';
import { projectName } from '../src/sim/io';
import { composeFile, faultFile } from '../src/sim/io';
import { judgeNow } from '../src/sim/io';
import { runOnce } from '../src/sim/io';
import { scrub } from '../src/sim';
import { redact } from '../src/sim';
import { CLI_CHILD, SIM_DIR } from './places';
import { textValue } from '../src/kernel';
import { isRecord, setField } from '../src/kernel';
import type { FakeCall } from './bench';
import {
  dig,
  first,
  isNumber,
  isText,
  last,
  listOfKind,
  must,
  optional,
  portOf,
  shape,
} from './guards';
import { isList, parsed } from './helpers';
import { manifestOf } from './sim-calls';
import { isContainer, type Container } from './sim-fake';
import type { Context } from './sim-calls';
import type { Manifest } from '../src/sim';

const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const svc = (c: Container) => c.Config.Labels['com.docker.compose.service'];
const MANIFEST = {
  services: {
    app: { health: 'healthcheck' },
    mongo2: { health: 'healthcheck' },
    mongo3: { health: 'healthcheck' },
    redpanda: { health: 'healthcheck' },
    'mock-payments': { health: 'healthcheck' },
  },
  mocks: { payments: { service: 'mock-payments', port: 8080 } },
  door: { app: 3000 },
} satisfies Partial<Manifest>;
const SERVICES = ['mongo2', 'mongo3', 'redpanda', 'mock-payments'];

// Docker as it answered when probed: a plain `network connect` drops the service name from the aliases, `--alias` keeps it.
// Sits on top of another fake (the run rig's, or one of its own) and passes down what it does not know.
type Faulting = { readonly extraNet?: boolean; readonly dropAlias?: boolean };

const atOnce = (answer: ReturnType<FakeCall>) => {
  if (answer instanceof Promise) assert.fail('docker did not answer at once');
  return answer;
};

function withFaults(
  project: string,
  { below, extraNet = false, dropAlias = false }: Faulting & { readonly below: FakeCall },
) {
  const net = `${project}_sealed`;
  const calls: string[] = [];
  const state = {
    calls,
    gone: new Set<string>(),
    aliases: new Map<string, readonly string[]>(),
    mappings: new Set<unknown>(),
  };
  const fn: FakeCall = (args, options) => {
    const line = args.join(' ');
    state.calls.push(line);
    const [a, b] = args;
    const service = args
      .find((x) => x.startsWith('label=com.docker.compose.service='))
      ?.split('=')
      .pop();
    if (a === 'ps' && service)
      return ok(service === 'app' || SERVICES.includes(service) ? `id-${service}\n` : '');
    if (['kill', 'start', 'pause', 'unpause'].includes(a ?? '')) return ok(args.at(-1));
    if (a === 'network' && b === 'disconnect') return (state.gone.add(last(args)), ok());
    if (a === 'network' && b === 'connect') {
      state.gone.delete(last(args));
      state.aliases.set(
        last(args),
        dropAlias ? [] : args.filter((_, i) => args[i - 1] === '--alias'),
      );
      return ok();
    }
    if (a === 'exec' && args.includes('curl')) {
      if (args.includes('POST'))
        return ok(
          (state.mappings.add(parsed(must(args[args.indexOf('-d') + 1]), shape({ id: isText })).id),
          '201'),
        );
      return ok(state.mappings.delete(last(args).split('/').pop()) ? '200' : '404');
    }
    if (a === 'compose' && args.includes('exec'))
      return { status: args[args.indexOf('-T') + 2] === 'false' ? 1 : 0, stdout: '', stderr: '' };
    if (a === 'inspect') {
      const listed = parsed(atOnce(below(args, options)).stdout, listOfKind(isContainer));
      const shown = listed.map((c) => {
        if (svc(c) === 'door') return c;
        const mine = state.aliases.get(c.Id) ?? [c.Name.replace(/^\//, ''), svc(c)];
        const nets = state.gone.has(c.Id)
          ? {}
          : {
              [net]: { Aliases: [...mine, c.Id.slice(0, 12)] },
              ...(extraNet && state.aliases.has(c.Id) ? { bridge: {} } : {}),
            };
        return { ...c, NetworkSettings: { ...c.NetworkSettings, Networks: nets } };
      });
      return ok(JSON.stringify(shown));
    }
    return below(args, options);
  };
  return { ...state, bench: benchOf(fn) };
}

function harness(t: TestContext, options: Faulting = {}) {
  const root = tempProject(t);
  const project = projectName(root);
  const base = fakeDocker({
    project,
    mutate: ({ containers }) => {
      const app = containers.find((c) => svc(c) === 'app');
      for (const s of SERVICES) {
        const c = clone(must(app));
        setField(c.Config.Labels, 'com.docker.compose.service', s);
        setField(c, 'Name', `/${project}-${s}-1`);
        containers.push(c);
      }
    },
  });
  base.fn(['compose', 'x', 'create']);
  base.fn(['compose', 'x', 'start']);
  const state = withFaults(project, { ...options, below: base.fn });
  const aimed: Context = {
    bench: state.bench,
    root,
    manifest: MANIFEST,
    door: {},
    file: 'sim.compose.json',
    secrets: [],
    dir: join(root, 'cache'),
    online: false,
  };
  const faults = createFaults(aimed);
  const ctx: Context = { ...aimed, faults };
  return { ...state, root, project, ctx, faults, net: `${project}_sealed` };
}

const fault = (action: string, rest: object = {}) => ({
  kind: 'fault',
  says: `Do ${action}.`,
  action,
  ...rest,
});
const isFault = shape({ action: isText, service: optional(isText) });
const ids = (h: { readonly root: string }) =>
  parsed(readFileSync(faultFile(h.root), 'utf8'), listOfKind(isFault));

test('each service fault issues the one docker command it stands for, and a connect asks for the service name back', (t) => {
  const h = harness(t);
  const run = (action: string, service: string) => h.faults.apply({ action, service });
  for (const [action, expected] of [
    ['stop', 'kill id-mongo2'],
    ['pause', 'pause id-mongo3'],
    ['disconnect', `network disconnect ${h.net} id-redpanda`],
  ] satisfies [string, string][]) {
    h.calls.splice(0);
    run(action, last(expected.split(' ')).slice(3));
    assert.ok(h.calls.includes(expected), `${action}: ${h.calls.join(' | ')}`);
  }
  h.calls.splice(0);
  run('connect', 'redpanda');
  run('resume', 'mongo3');
  run('start', 'mongo2');
  assert.ok(
    h.calls.includes(
      `network connect --alias ${h.project}-redpanda-1 --alias redpanda ${h.net} id-redpanda`,
    ),
    h.calls.join('\n'),
  );
  assert.ok(h.calls.includes('unpause id-mongo3') && h.calls.includes('start id-mongo2'));
  assert.deepEqual(h.faults.active(), []);
});

test('a connect is followed by an inspect, and a service that came back without its name or on another network is refused', (t) => {
  const h = harness(t);
  h.faults.apply({ action: 'disconnect', service: 'mongo2' });
  h.calls.splice(0);
  h.faults.apply({ action: 'connect', service: 'mongo2' });
  const at = h.calls.findIndex((c) => c.startsWith('network connect'));
  assert.ok(
    h.calls.slice(at + 1).some((c) => c.startsWith('inspect id-mongo2')),
    'inspected after the connect',
  );
  const lost = harness(t, { dropAlias: true });
  lost.faults.apply({ action: 'disconnect', service: 'mongo2' });
  assert.throws(
    () => lost.faults.apply({ action: 'connect', service: 'mongo2' }),
    (e) => e instanceof FaultError && /no longer answers to its name/.test(e.message),
  );
  const wrongNet = harness(t, { extraNet: true });
  wrongNet.faults.apply({ action: 'disconnect', service: 'mongo2' });
  assert.throws(
    () => wrongNet.faults.apply({ action: 'connect', service: 'mongo2' }),
    /not to the sealed network alone/,
  );
  assert.equal(
    wrongNet.faults.active().length,
    1,
    'a fault that could not be undone stays on the list',
  );
});

test('a fault is on the active list from before its command runs until its undo, with both times in the log', (t) => {
  const h = harness(t);
  h.faults.apply({ action: 'stop', service: 'mongo2' });
  assert.deepEqual(
    ids(h).map((f) => [f.action, f.service]),
    [['stop', 'mongo2']],
  );
  h.faults.apply({ action: 'start', service: 'mongo2' });
  assert.equal(existsSync(faultFile(h.root)) ? ids(h).length : 0, 0);
  assert.match(textValue(first(h.faults.log).startedAt), /^\d{4}-/);
  assert.deepEqual([first(h.faults.log).action, first(h.faults.log).endedBy], ['stop', 'step']);
  assert.match(textValue(first(h.faults.log).endedAt), /^\d{4}-/);
});

test('misordered or unknown faults are refused with the reason, and a command that fails leaves nothing active', (t) => {
  const h = harness(t);
  assert.throws(
    () => h.faults.apply({ action: 'start', service: 'mongo2' }),
    /undoes a stop of the same service made earlier/,
  );
  assert.throws(
    () => h.faults.apply({ action: 'stop', service: 'door' }),
    /not a service of this simulation/,
  );
  assert.throws(() => h.faults.apply({ action: 'stop', service: 'nope' }), /not a service/);
  h.faults.apply({ action: 'stop', service: 'mongo2' });
  assert.throws(
    () => h.faults.apply({ action: 'pause', service: 'mongo2' }),
    /already has a stop fault active/,
  );
  // The step carries a key the fault does not read.
  const flagged = { action: 'stop', service: 'mongo2', online: true };
  assert.throws(() => h.faults.apply(flagged), FaultError);
  const online = createFaults({ ...h.ctx, online: true });
  assert.throws(
    () => online.apply({ action: 'stop', service: 'mongo3' }),
    /does not run with the network on/,
  );
});

test('every fault is undone in reverse order, and what cannot be undone is returned and stays active', (t) => {
  const h = harness(t);
  for (const [action, service] of [
    ['stop', 'mongo2'],
    ['pause', 'mongo3'],
    ['disconnect', 'redpanda'],
  ] satisfies [string, string][])
    h.faults.apply({ action, service });
  h.faults.apply({ action: 'slow', api: 'payments', path: '/v1', ms: 5000 });
  h.calls.splice(0);
  assert.deepEqual(h.faults.undoAll('cleanup'), []);
  const order = h.calls
    .filter((c) => /^(start|unpause|network connect|exec)/.test(c))
    .map((c) => c.split(' ')[0] + (c.includes('DELETE') ? '-mock' : ''));
  assert.deepEqual(order, ['exec-mock', 'network', 'unpause', 'start']);
  assert.equal(h.faults.active().length, 0);
  assert.deepEqual(
    h.faults.log.map((l) => l.endedBy),
    ['cleanup', 'cleanup', 'cleanup', 'cleanup'],
  );
});

test('mock faults are set through the admin API as the one mapping the step names, and restore removes it; a mapping that is already gone is fine', (t) => {
  const h = harness(t);
  const post = () =>
    parsed(
      must(
        must(h.calls.findLast((c) => c.includes('POST')))
          .split(' -d ')[1]
          ?.split(' http://')[0],
      ),
      isRecord,
    );
  h.faults.apply({
    action: 'slow',
    api: 'payments',
    path: '/v1/charges',
    method: 'POST',
    ms: 5000,
    json: { ok: true },
  });
  assert.deepEqual(
    [
      dig(post(), 'request'),
      dig(post(), 'response', 'fixedDelayMilliseconds'),
      dig(post(), 'priority'),
    ],
    [{ urlPathPattern: '/v1/charges(/.*)?', method: 'POST' }, 5000, 1],
  );
  h.faults.apply({ action: 'error', api: 'payments', path: '/v1', status: 500 });
  assert.deepEqual(dig(post(), 'response'), { status: 500 });
  h.faults.apply({ action: 'drop', api: 'payments', path: '/v1' });
  assert.equal(dig(post(), 'response', 'fault'), 'CONNECTION_RESET_BY_PEER');
  assert.equal(h.faults.active().length, 3);
  h.mappings.clear();
  h.faults.apply({ action: 'restore', api: 'payments' });
  assert.equal(h.faults.active().length, 0);
  assert.equal(
    h.faults.log.every((l) => l.endedBy === 'step'),
    true,
  );
  const refused = createFaults(h.ctx);
  assert.throws(
    () => refused.apply({ action: 'error', api: 'shipping', path: '/v1', status: 500 }),
    /mock is not running/,
  );
});

test('a scenario that fails after stop still issues start, and its record holds the fault with both times', async (t) => {
  const h = harness(t);
  const sc = scenario(
    [
      fault('stop', { service: 'mongo2' }),
      { kind: 'run', says: 'Look.', service: 'app', argv: ['false'], expect: { exit: 0 } },
    ],
    { cleanup: [{ kind: 'run', says: 'Check.', service: 'app', argv: ['true'] }] },
  );
  const result = await playScenario(h.ctx, 's', sc);
  assert.equal(result.ok, false);
  assert.ok(h.calls.includes('start id-mongo2'));
  assert.deepEqual(
    must(result.faults).map((f) => [dig(f, 'action'), dig(f, 'target'), dig(f, 'endedBy')]),
    [['stop', 'mongo2', 'cleanup']],
  );
  assert.deepEqual(
    result.steps.map((s) => s['kind']),
    ['fault', 'run', 'fault', 'run'],
  );
  assert.equal(result.steps[2]?.ok, true);
  assert.equal(existsSync(faultFile(h.root)) ? ids(h).length : 0, 0);
});

test('faults are undone before the cleanup steps run, so a whole-system check sees the system restored', async (t) => {
  const h = harness(t);
  const sc = scenario([fault('pause', { service: 'mongo3' })], {
    cleanup: [{ kind: 'run', says: 'Check.', service: 'app', argv: ['true'] }],
  });
  await playScenario(h.ctx, 's', sc);
  assert.ok(
    h.calls.findIndex((c) => c === 'unpause id-mongo3') <
      h.calls.findIndex((c) => /exec -T app true/.test(c)),
  );
});

test('a step that throws still undoes the fault', async (t) => {
  const h = harness(t);
  const sc = scenario([
    fault('stop', { service: 'mongo2' }),
    { kind: 'run', says: 'Look.', service: 'app', argv: ['x'] },
  ]);
  const real = h.calls.push.bind(h.calls);
  setField(h.calls, 'push', (...lines) => {
    if (lines.some((line) => /exec -T app x/.test(line))) throw new Error('docker crashed');
    return real(...lines);
  });
  await assert.rejects(() => playScenario(h.ctx, 's', sc), /docker crashed/);
  assert.ok(h.calls.includes('start id-mongo2'));
  assert.equal(h.faults.active().length, 0);
});

test('an interrupted run undoes the fault before it removes the containers and leaves no fault recorded', async (t) => {
  const rig = await simRig(t, {
    scenarios: {
      out: scenario([
        fault('stop', { service: 'app' }),
        { kind: 'request', says: 'Ask.', method: 'GET', path: '/health' },
      ]),
    },
  });
  const project = projectName(rig.root);
  const h = withFaults(project, { below: rig.fn });
  const exit = t.mock.method(process, 'exit', () => {});
  setField(rig, 'mutate', () => {
    if (exit.mock.callCount() === 0) process.emit('SIGINT', 'SIGINT');
  });
  await runOnce(h.bench.env(rig.root), { ref: 'head', images: {}, names: [] }, () => {});
  assert.equal(exit.mock.calls[0]?.arguments[0], 130);
  assert.ok(
    h.calls.indexOf('kill id-app') < h.calls.indexOf('start id-app'),
    'the fault was started and then undone',
  );
  assert.ok(
    h.calls.indexOf('start id-app') < h.calls.findIndex((c) => c.startsWith('rm -f -v')),
    'undone before the containers were removed',
  );
  assert.equal(existsSync(faultFile(rig.root)), false);
});

test('sim status lists an active fault and sim run refuses to start with one, naming sim down', async (t) => {
  const rig = await simRig(t);
  put(
    rig.root,
    '.phaseproof/runs/sim-faults.json',
    JSON.stringify([
      {
        id: 'x',
        action: 'pause',
        service: 'app',
        since: '2026-12-13T00:00:00Z',
        scenario: 'broker-restart',
      },
    ]),
  );
  const status = await rig.bench.cliAsync(rig.root, 'sim', 'status');
  assert.match(
    status.out,
    /ACTIVE FAULTS[\s\S]*pause app \(since 2026-12-13T00:00:00Z, scenario broker-restart\)/,
  );
  await assert.rejects(
    () => runOnce(rig.bench.env(rig.root), { ref: 'head', images: {}, names: [] }, () => {}),
    /a fault is still active from an earlier run \(pause app\)\. Run phaseproof sim down/,
  );
  assert.equal((await rig.bench.cliAsync(rig.root, 'sim', 'down')).code, 0);
  assert.equal(existsSync(faultFile(rig.root)), false);
  assert.match(
    (await rig.bench.cliAsync(rig.root, 'sim', 'status')).out,
    /no simulation is running/,
  );
});

test('the run record keeps what happened to every service at the end, and sim status says so once the simulation is gone', async (t) => {
  const rig = await simRig(t);
  const { record } = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'head', images: {}, names: [] },
    () => {},
  );
  assert.equal(record.counts, true);
  const status = await rig.bench.cliAsync(rig.root, 'sim', 'status');
  assert.match(status.out, /at the end of the last run: 2 services, all healthy; no active faults/);
});

const CTX = {
  door: { app: 3000 },
  mocks: { payments: { service: 'mock-payments', port: 8080 } },
  services: { app: {}, mongo1: {}, 'mock-payments': {} },
  browser: undefined,
};
const problems = (step: Readonly<Record<string, unknown>>) =>
  checkScenario(scenario([step]), CTX)
    .map((p) => `${p.at}: ${p.key}: ${p.message}`)
    .join('\n');

test('the fault step is checked as strictly as the others, in fixed words that never repeat the file', () => {
  assert.equal(problems(fault('stop', { service: 'mongo1' })), '');
  assert.equal(
    problems(fault('stop', { service: '{{primary.host}}' })).includes('capture'),
    true,
    'a reference needs an earlier capture',
  );
  assert.equal(
    checkScenario(
      scenario([
        {
          kind: 'run',
          says: 'x',
          service: 'mongo1',
          argv: ['id'],
          capture: { name: 'primary', pick: { host: 'output' } },
        },
        fault('stop', { service: '{{primary.host}}' }),
      ]),
      CTX,
    ).length,
    0,
  );
  assert.equal(problems(fault('slow', { api: 'payments', path: '/v1', ms: 5000 })), '');
  assert.equal(
    problems(fault('error', { api: 'payments', path: '/v1', status: 500, method: 'POST' })),
    '',
  );
  assert.equal(problems(fault('drop', { api: 'payments', path: '/v1' })), '');
  assert.equal(problems(fault('restore', { api: 'payments' })), '');
  for (const [step, expected] of [
    [fault('explode', { service: 'mongo1' }), /step 1: action: must be one of stop, start/],
    [fault('stop'), /step 1: service: is missing/],
    [fault('stop', { service: 'redis' }), /step 1: service: must be a service of this simulation/],
    [fault('stop', { service: 'mongo1', ms: 5 }), /step 1: ms: is not used by stop/],
    [fault('slow', { api: 'payments', path: '/v1' }), /step 1: ms: is missing/],
    [
      fault('slow', { api: 'payments', path: '/v1', ms: 0 }),
      /step 1: ms: must be a whole number of milliseconds/,
    ],
    [
      fault('error', { api: 'payments', path: '/v1', status: 200 }),
      /step 1: status: must be an error status/,
    ],
    [
      fault('error', { api: 'shipping', path: '/v1', status: 500 }),
      /step 1: api: must be an API listed under mocks/,
    ],
    [fault('drop', { api: 'payments' }), /step 1: path: is missing/],
    [fault('restore', { api: 'payments', ms: 5 }), /step 1: ms: is not used by restore/],
    [
      fault('slow', { api: 'payments', path: '/v1', ms: 5, json: [1] }),
      /step 1: json: must be one JSON object/,
    ],
  ] satisfies [Readonly<Record<string, unknown>>, RegExp][])
    assert.match(problems(step), expected, JSON.stringify(step));
  const hostile = problems(fault('stop', { service: 'SECRET-TEXT-FROM-FILE' }));
  assert.doesNotMatch(hostile, /SECRET-TEXT/);
});

test('a 1 MB scenario or a 1 MB value in a fault step is refused in well under 5 seconds', (t) => {
  const started = Date.now();
  const root = tempProject(t);
  put(root, 'sim/scenarios/big.json', `{"title":"${'x'.repeat(1024 * 1024)}"}`);
  assert.throws(
    () => loadScenarios(root, manifestOf({})),
    /must be a plain file of at most 128 KB/,
  );
  const big = checkScenario(
    scenario([
      fault('slow', {
        api: 'payments',
        path: `/${'a'.repeat(1024 * 1024)}`,
        ms: 1,
        json: { v: 'y'.repeat(1024 * 1024) },
      }),
    ]),
    CTX,
  );
  assert.ok(big.length > 0);
  const many = checkScenario(
    scenario(Array.from({ length: 100000 }, () => fault('stop', { service: 'mongo1' }))),
    CTX,
  );
  assert.match(textValue(many[0]?.message), new RegExp(`needs 1 to ${LIMITS.steps} steps`));
  assert.ok(Date.now() - started < 5000);
});

test('a wait gives each attempt only the time it has left, so a slow answer cannot pass after its limit', async (t) => {
  const server = createServer((_req, res) => setTimeout(() => res.end('{"ok":true}'), 3000));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const poll = { kind: 'request', method: 'GET', path: '/x', expect: { status: 200 } };
  const started = Date.now();
  const r = await playScenario(
    {
      bench: benchOf(),
      root: tempProject(t),
      manifest: { mocks: {} },
      door: { app: portOf(server) },
      secrets: [],
      dir: tempProject(t),
    },
    'w',
    scenario([{ kind: 'wait', says: 'Wait.', within: 1, poll }]),
  );
  assert.equal(r.steps[0]?.['why'], 'timeout');
  assert.ok(Date.now() - started < 2500, `${Date.now() - started} ms`);
});

test('a wait makes no further attempt when the timer of its last attempt fires a moment before the clock gets there', async (t) => {
  const asked: (string | undefined)[] = [];
  const server = createServer((req) => asked.push(req.url));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const poll = { kind: 'request', method: 'GET', path: '/x', expect: { status: 200 } };
  const clock = Date.now;
  const reads: number[] = [];
  // The first read sets the limit. When the attempt has run out of time, the clock stands 20 ms before it.
  t.mock.method(Date, 'now', () => {
    reads.push(clock());
    const passed = last(reads) - first(reads);
    return first(reads) + (passed < 900 ? 0 : Math.max(980, passed - 1000));
  });
  const r = await playScenario(
    {
      bench: benchOf(),
      root: tempProject(t),
      manifest: { mocks: {} },
      door: { app: portOf(server) },
      secrets: [],
      dir: tempProject(t),
    },
    'w',
    scenario([{ kind: 'wait', says: 'Wait.', within: 1, poll }]),
  );
  assert.equal(r.steps[0]?.['why'], 'timeout');
  assert.equal(asked.length, 1);
});

const isRecipe = shape({
  title: isText,
  why: isText,
  cleanup: optional(listOfKind(shape({ kind: isText }))),
  steps: listOfKind(shape({ kind: isText, within: optional(isNumber) })),
});
const read = (rel: string) =>
  parsed(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'), isRecipe);
const RECIPES = [
  'replica-down',
  'primary-down',
  'broker-restart',
  'api-slow',
  'api-error',
  'connection-dropped',
];
const FAILURES = [
  'mongo-secondary-down',
  'mongo-primary-down',
  'broker-restart',
  'payments-500',
  'payments-slow',
];

test('the six recipes and the example failure scenarios are valid, open with the wanted behaviour, say why this fault, and end by checking the system is whole', () => {
  const ctx = {
    door: { app: 3000 },
    mocks: { payments: { service: 'mock-payments', port: 8080 } },
    services: { app: {}, mongo1: {}, redpanda: {}, 'mock-payments': {} },
    browser: undefined,
  };
  const files = [
    ...RECIPES.map((n) => `templates/scenarios/${n}.json`),
    ...FAILURES.map((n) => `examples/orders/sim/scenarios/${n}.json`),
  ];
  for (const file of files) {
    const sc = read(file);
    assert.deepEqual(checkScenario(sc, ctx), [], file);
    assert.ok(
      /^[A-Z].*\.$/.test(sc.title) && !sc.title.includes('. '),
      `${file} opens with one sentence`,
    );
    assert.match(
      sc.why,
      /stop|pause|slowed|erroring|answers the status|resets the connection/,
      `${file} says which fault and why`,
    );
    assert.ok(
      sc.cleanup?.some((s) => s.kind === 'wait'),
      `${file} ends by checking the system is whole`,
    );
  }
  for (const file of files.filter((f) => /replica|primary|broker/.test(f)))
    assert.match(read(file).why, /\bstop\b/, `${file} says stop against pause`);
  assert.deepEqual(
    must(
      read('examples/orders/sim/scenarios/mongo-primary-down.json').steps.find(
        (s) => s.kind === 'wait',
      ),
    ).within,
    30,
  );
});

// Real signals sent to the real command in its own process: process.emit cannot show that a second signal, or the main path failing at the same time,
// leaves the cleanup alone. The online path is the same simUp and the same registry; `--online` itself needs a terminal, so these run the sealed commands.
const POSIX =
  process.platform === 'win32'
    ? 'POSIX signals: closing a terminal sends SIGHUP, which Windows has not'
    : false;
const appears = (file: string, pattern: RegExp) =>
  waitFor(
    () => existsSync(file) && pattern.test(readFileSync(file, 'utf8')),
    20000,
    `${pattern} in ${file}`,
  );

type Cut = {
  readonly argv: readonly string[];
  readonly marker: RegExp;
  readonly signal: NodeJS.Signals;
};
type Ended = { readonly code: number | null; readonly sig: NodeJS.Signals | null };

async function cut(t: TestContext, { argv, marker, signal }: Cut) {
  const rig = await simRig(t, {
    scenarios: {
      health: scenario([
        { kind: 'request', says: 'Ask.', method: 'GET', path: '/health', expect: { status: 200 } },
      ]),
    },
  });
  const logFile = join(rig.root, 'docker.log');
  const proc = spawn(process.execPath, [CLI_CHILD, rig.root, '3000', '4000', ...argv], {
    cwd: rig.root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => proc.kill('SIGKILL'));
  const heard: { out: string[]; err: string[] } = { out: [], err: [] };
  proc.stdout.on('data', (d) => heard.out.push(String(d)));
  proc.stderr.on('data', (d) => heard.err.push(String(d)));
  const said = () => ({ out: heard.out.join(''), err: heard.err.join('') });
  const exited = new Promise<Ended>((done) => proc.on('close', (code, sig) => done({ code, sig })));
  await appears(logFile, marker);
  await new Promise((r) => setTimeout(r, 300));
  const before = said();
  proc.kill(signal);
  await new Promise((r) => setTimeout(r, 150));
  proc.kill(signal);
  const { code, sig } = await exited;
  return { rig, code, sig, before, seen: said(), log: readFileSync(logFile, 'utf8').split('\n') };
}

const CASES = [
  ['sim up', ['sim', 'up'], /create --build/, 'during create'],
  ['sim run', ['sim', 'run'], /create --build/, 'during create'],
  ['sim run', ['sim', 'run'], /^DOOR$/m, 'during a scenario'],
  ['sim compare', ['sim', 'compare'], /create --build/, "during the before run's build"],
] satisfies [string, string[], RegExp, string][];
for (const [name, argv, marker, when] of CASES) {
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGHUP', 129],
  ] satisfies [NodeJS.Signals, number][]) {
    test(
      `${name} ${when}: ${signal} sent twice leaves exit ${code}, no keys, a stamped record, nothing built left, and no output before the cleanup`,
      { skip: POSIX },
      async (t) => {
        const r = await cut(t, { argv, marker, signal });
        assert.deepEqual([r.code, r.sig], [code, null]);
        assert.equal(existsSync(composeFile(r.rig.root)), false);
        const stamped = join(r.rig.root, '.phaseproof/runs/phase-01-sim.json');
        assert.match(
          textValue(dig(parsed(readFileSync(stamped, 'utf8'), isRecord), 'interrupted')),
          /^\d{4}-/,
        );
        assert.equal(r.seen.out, r.before.out, 'nothing was printed on stdout after the signal');
        assert.doesNotMatch(
          r.seen.out + r.seen.err,
          /aborted|could not create|Everything was removed/,
        );
        assert.equal(
          r.seen.err,
          signal === 'SIGHUP'
            ? r.before.err
            : `${r.before.err}interrupted: what was started has been removed\n`,
        );
        const rm = r.log.findIndex((l) => l.startsWith('rm -f -v'));
        if (/create/.test(when))
          assert.ok(
            r.log.indexOf('create settled') > -1 && rm > r.log.indexOf('create settled'),
            'the containers are removed after the create in flight finished',
          );
        assert.ok(rm > -1, 'the containers were removed');
        assert.equal(
          spawnSync('git', ['worktree', 'list'], { cwd: r.rig.root, encoding: 'utf8' })
            .stdout.trim()
            .split('\n').length,
          1,
          'no worktree left',
        );
      },
    );
  }
}

test('nothing in the simulation installs a signal listener except the stopper: every layer goes through the one registry, online included', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = ['src/sim', SIM_DIR].flatMap((dir) =>
    (existsSync(join(root, dir))
      ? readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
      : []
    )
      .map((name) => `${dir}/${name.replaceAll('\\', '/')}`)
      .filter((name) => /\.(ts|mjs)$/.test(name)),
  );
  const stopper = 'src/sim/io/environment/stopper.ts';
  assert.ok(files.includes(stopper) && files.length > 20, `${files.length} files read`);
  for (const file of files.filter((f) => f !== stopper))
    assert.doesNotMatch(
      readFileSync(join(root, file), 'utf8'),
      /process\.(on|once|addListener|prependListener)\(|SIGINT|SIGHUP/,
      file,
    );
});

// A real `docker` program on PATH: the abort that spawn reports at once is not the exit, and the create that was in flight still makes its container.
const withFakeDocker = (t: TestContext) => {
  const dir = tempProject(t);
  mkdirSync(join(dir, 'bin'));
  writeFileSync(
    join(dir, 'bin/docker'),
    `#!${process.execPath}\n${readFileSync(new URL('./fixtures/fake-docker.mjs', import.meta.url), 'utf8')}`,
  );
  chmodSync(join(dir, 'bin/docker'), 0o755);
  return {
    dir,
    env: {
      ...process.env,
      PATH: `${join(dir, 'bin')}:${process.env['PATH']}`,
      FAKE_DOCKER_DIR: dir,
    },
  };
};

for (const [signal, code, program, called] of [
  ['SIGINT', 130, 'scripts', ''],
  ['SIGHUP', 129, 'scripts', ''],
  ['SIGINT', 130, 'bin', ', started by the short name'],
] satisfies [NodeJS.Signals, number, string, string][]) {
  test(
    `${signal} during a docker create that finishes after TERM: the container it makes is swept, and the message says so${called}`,
    { skip: POSIX },
    async (t) => {
      const rig = await simRig(t);
      const fake = withFakeDocker(t);
      const proc = spawn(
        process.execPath,
        [fileURLToPath(new URL(`../${program}/phaseproof.mjs`, import.meta.url)), 'sim', 'up'],
        { cwd: rig.root, env: fake.env, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      t.after(() => proc.kill('SIGKILL'));
      const err: string[] = [];
      proc.stderr.on('data', (d) => err.push(String(d)));
      const exited = new Promise((done) => proc.on('exit', (c, sig) => done({ code: c, sig })));
      await appears(join(fake.dir, 'calls.log'), /create started/);
      proc.kill(signal);
      assert.deepEqual(await exited, { code, sig: null });
      const calls = readFileSync(join(fake.dir, 'calls.log'), 'utf8').split('\n');
      assert.ok(calls.includes('CONTAINER CREATED'), 'the create did finish after the signal');
      assert.deepEqual(
        readdirSync(join(fake.dir, 'containers')),
        [],
        'and what it made was removed',
      );
      assert.ok(
        calls.findLastIndex((c) => c.startsWith('rm -f -v c1')) >
          calls.indexOf('CONTAINER CREATED'),
      );
      assert.equal(
        err.join(''),
        signal === 'SIGHUP' ? '' : 'interrupted: what was started has been removed\n',
      );
    },
  );
}

for (const signal of ['SIGINT', 'SIGHUP'] satisfies NodeJS.Signals[]) {
  test(
    `${signal} during a slow run step: no output after it, and the next step never starts`,
    { skip: POSIX },
    async (t) => {
      const slow = scenario([
        { kind: 'run', says: 'Slow one.', service: 'app', argv: ['slow'], expect: { exit: 0 } },
        { kind: 'run', says: 'Next one.', service: 'app', argv: ['next'] },
      ]);
      const rig = await simRig(t, { scenarios: { slow } });
      const logFile = join(rig.root, 'docker.log');
      const proc = spawn(process.execPath, [CLI_CHILD, rig.root, '300', '0', 'sim', 'run'], {
        cwd: rig.root,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      t.after(() => proc.kill('SIGKILL'));
      const out: string[] = [];
      proc.stdout.on('data', (d) => out.push(String(d)));
      proc.stderr.resume();
      const exited = new Promise((done) => proc.on('close', (c) => done(c)));
      await appears(logFile, / exec -T app slow/);
      await new Promise((r) => setTimeout(r, 300));
      const before = out.join('');
      proc.kill(signal);
      await exited;
      assert.equal(out.join(''), before, 'nothing printed after the signal');
      assert.doesNotMatch(readFileSync(logFile, 'utf8'), / exec -T app next/);
    },
  );
}

test('a message that cannot be written does not stop the cleanup, which runs before it', async (t) => {
  const ran: string[] = [];
  const done = new Promise((resolve) => {
    t.mock.method(process, 'exit', (c: unknown) => resolve(c));
  });
  t.mock.method(process.stderr, 'write', () => {
    ran.push('message');
    throw new Error('terminal closed');
  });
  const { stopper } = benchOf();
  const off = [
    stopper.on('keys', () => ran.push('keys')),
    stopper.on('teardown', () => ran.push('teardown')),
  ];
  process.emit('SIGINT', 'SIGINT');
  assert.equal(await done, 130);
  off.forEach((f) => f());
  assert.deepEqual(
    ran,
    ['keys', 'teardown', 'teardown', 'message'],
    'teardown runs twice, the second a sweep, and the message comes last',
  );
});

// Ctrl-C goes to the whole process group, so these children are started in one of their own and the test signals the group, as a terminal does.
const spawnGroup = (
  t: TestContext,
  cwd: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
) => {
  const proc = spawn(process.execPath, args, {
    cwd,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => {
    try {
      process.kill(-must(proc.pid), 'SIGKILL');
    } catch (error) {
      if (!(error instanceof Error)) throw error; // already gone
    }
  });
  const seen = { out: '', err: '' };
  proc.stdout.on('data', (d) => setField(seen, 'out', seen.out + d));
  proc.stderr.on('data', (d) => setField(seen, 'err', seen.err + d));
  return {
    proc,
    seen,
    exited: new Promise((done) => proc.on('exit', (code, sig) => done({ code, sig }))),
    ctrlC: () => process.kill(-must(proc.pid), 'SIGINT'),
  };
};
const CLI = fileURLToPath(new URL('../scripts/phaseproof.mjs', import.meta.url));

test(
  'Ctrl-C to the process group just after create returned: docker children are not hit, so it is 130, stamped, swept, and never "no container was created"',
  { skip: POSIX },
  async (t) => {
    const rig = await simRig(t);
    const fake = withFakeDocker(t);
    const run = spawnGroup(t, rig.root, [CLI, 'sim', 'up'], {
      ...fake.env,
      FAKE_CREATE_MS: '400',
      FAKE_PS_MS: '500',
    });
    await appears(join(fake.dir, 'calls.log'), /CONTAINER CREATED/);
    await new Promise((r) => setTimeout(r, 100));
    run.ctrlC();
    assert.deepEqual(await run.exited, { code: 130, sig: null });
    assert.match(
      String(
        parsed(
          readFileSync(join(rig.root, '.phaseproof/runs/phase-01-sim.json'), 'utf8'),
          isRecord,
        )['interrupted'],
      ),
      /^\d{4}-/,
      readFileSync(join(rig.root, '.phaseproof/runs/phase-01-sim.json'), 'utf8') +
        JSON.stringify(run.seen),
    );
    assert.deepEqual(readdirSync(join(fake.dir, 'containers')), []);
    assert.doesNotMatch(
      run.seen.out + run.seen.err,
      /no container was created|Everything was removed/,
    );
  },
);

test(
  'Ctrl-C landing on the teardown\'s ps and on the sweep\'s cannot make it read "no containers": what the create made is swept and the message is true',
  { skip: POSIX },
  async (t) => {
    const rig = await simRig(t);
    const fake = withFakeDocker(t);
    const run = spawnGroup(t, rig.root, [CLI, 'sim', 'up'], { ...fake.env, FAKE_PS_MS: '500' });
    await appears(join(fake.dir, 'calls.log'), /create started/);
    run.ctrlC();
    for (const pause of range(24).map(() => 150)) {
      await new Promise((r) => setTimeout(r, pause));
      try {
        run.ctrlC();
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        break;
      }
    }
    assert.deepEqual(await run.exited, { code: 130, sig: null });
    assert.deepEqual(readdirSync(join(fake.dir, 'containers')), [], 'nothing is left');
    assert.doesNotMatch(run.seen.out + run.seen.err, /Everything was removed/);
    assert.match(run.seen.err, /removed|sim down/);
    assert.ok(existsSync(join(rig.root, '.phaseproof')));
  },
);

test(
  'Ctrl-C landing during the end-of-run cleanup of a normal sim run is handled: exit 130, the user is told, the containers are removed, no summary',
  { skip: POSIX },
  async (t) => {
    const rig = await simRig(t);
    const run = spawnGroup(t, rig.root, [CLI_CHILD, rig.root, '100', '0', 'sim', 'run'], {
      ...process.env,
      SELF_SIGINT_ON_RM: '1',
    });
    assert.deepEqual(await run.exited, { code: 130, sig: null });
    assert.match(run.seen.err, /^interrupted: what was started has been removed\n$/);
    assert.doesNotMatch(run.seen.out, /sim run \(after\)/);
    const calls = readFileSync(join(rig.root, 'docker.log'), 'utf8').split('\n');
    const at = calls.findIndex((c) => c.startsWith('rm -f -v id-'));
    assert.ok(
      calls.slice(at + 1).filter((c) => c.startsWith('ps -a -q')).length >= 2,
      'the registry looked again, twice, after the one that was cut in on',
    );
  },
);

// Docker Desktop's docker is a launcher; the real work is done by children in its group. Killing only the launcher leaves them running.
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return false;
  }
};
const gone = (pid: number) =>
  waitFor(() => !alive(pid), 6000, `the end of process ${pid}`).then(
    () => true,
    () => false,
  );

test(
  'an interrupt leaves no process of the docker group behind, even one that ignores TERM and holds the pipes',
  { skip: POSIX },
  async (t) => {
    const rig = await simRig(t);
    const fake = withFakeDocker(t);
    const run = spawnGroup(t, rig.root, [CLI, 'sim', 'up'], {
      ...fake.env,
      FAKE_GRANDCHILD: '1',
      FAKE_CREATE_MS: '30000',
    });
    await appears(join(fake.dir, 'worker.pid'), /\d/);
    const pid = Number(readFileSync(join(fake.dir, 'worker.pid'), 'utf8'));
    t.after(() => alive(pid) && process.kill(pid, 'SIGKILL'));
    assert.ok(alive(pid));
    run.proc.kill('SIGINT');
    assert.deepEqual(await run.exited, { code: 130, sig: null });
    assert.equal(await gone(pid), true, 'the worker is dead');
  },
);

test(
  'a docker call that times out takes its whole group with it, so a worker that ignores TERM is killed',
  { skip: POSIX },
  async (t) => {
    const fake = withFakeDocker(t);
    const saved = {
      PATH: process.env['PATH'],
      dir: process.env['FAKE_DOCKER_DIR'],
      grand: process.env['FAKE_GRANDCHILD'],
      ms: process.env['FAKE_CREATE_MS'],
    };
    setField(process.env, 'PATH', fake.env.PATH);
    setField(process.env, 'FAKE_DOCKER_DIR', fake.dir);
    setField(process.env, 'FAKE_GRANDCHILD', '1');
    setField(process.env, 'FAKE_CREATE_MS', '30000');
    t.after(() => {
      for (const [k, v] of Object.entries({
        PATH: saved.PATH,
        FAKE_DOCKER_DIR: saved.dir,
        FAKE_GRANDCHILD: saved.grand,
        FAKE_CREATE_MS: saved.ms,
      })) {
        if (v === undefined) delete process.env[k];
        else setField(process.env, k, v);
      }
    });
    const started = Date.now();
    const r = await benchOf()
      .docker(tempProject(t))
      .run(['compose', 'create'], { timeoutMs: 3000 });
    assert.equal(r.cut, 'timeout');
    assert.ok(Date.now() - started < 10000, `${Date.now() - started} ms`);
    const pid = Number(readFileSync(join(fake.dir, 'worker.pid'), 'utf8'));
    t.after(() => alive(pid) && process.kill(pid, 'SIGKILL'));
    assert.equal(await gone(pid), true, 'the worker is dead');
  },
);

test('Docker 24 says "network X not found": a missing sealed network is "not sealed" again, and any other failure of the inspect is an error', (t) => {
  const root = tempProject(t);
  const answer = { status: 1, stdout: '', stderr: 'Error: network pp-sim-x_sealed not found' };
  const bench = benchOf((args) => (args[0] === 'network' ? answer : ok()));
  const judged = () => judgeNow(bench.machine(root), 'pp-sim-x', doorSpec({ app: 3000 }));
  assert.match(textValue(judged().reasons[0]?.reason), /does not exist/);
  setField(answer, 'stderr', 'Cannot connect to the Docker daemon');
  assert.throws(judged, /did not finish/);
});

test('sim status says a compose model from an earlier run is still on disk, and sim down removes it', async (t) => {
  const rig = await simRig(t);
  put(rig.root, '.phaseproof/cache/phase-01-sim.compose.json', '{}');
  assert.match(
    (await rig.bench.cliAsync(rig.root, 'sim', 'status')).out,
    /a compose model from an earlier run is still on disk.*phaseproof sim down removes it/,
  );
  await rig.bench.cliAsync(rig.root, 'sim', 'down');
  assert.doesNotMatch((await rig.bench.cliAsync(rig.root, 'sim', 'status')).out, /compose model/);
});

test(
  'the output of a call that ended on its own is read to its end, even when the last of it comes after the program exited',
  { skip: POSIX },
  async (t) => {
    const fake = withFakeDocker(t);
    const saved = {
      PATH: process.env['PATH'],
      dir: process.env['FAKE_DOCKER_DIR'],
      late: process.env['FAKE_LATE_OUT'],
    };
    setField(process.env, 'PATH', fake.env.PATH);
    setField(process.env, 'FAKE_DOCKER_DIR', fake.dir);
    setField(process.env, 'FAKE_LATE_OUT', '1');
    t.after(() => {
      for (const [k, v] of Object.entries({
        PATH: saved.PATH,
        FAKE_DOCKER_DIR: saved.dir,
        FAKE_LATE_OUT: saved.late,
      })) {
        if (v === undefined) delete process.env[k];
        else setField(process.env, k, v);
      }
    });
    const r = await benchOf().docker(tempProject(t)).run(['ps']);
    assert.equal(r.stdout, 'part1\npart2\n');
  },
);

// rpk answers while a topic is still being made with a row that has no numbers yet; the strict parser stays, and the receive step looks again.
const rpk = (describes: (string | null)[]) => {
  const calls: string[] = [];
  const bench = benchOf((args) => {
    calls.push(args.join(' '));
    if (!args.includes('exec')) return ok('');
    if (args.includes('describe')) {
      const next = describes.length > 1 ? describes.shift() : describes[0];
      return next === null
        ? { status: 1, stdout: '', stderr: 'UNKNOWN_TOPIC_OR_PARTITION' }
        : ok(`PARTITION LEADER EPOCH REPLICAS LOG-START-OFFSET HIGH-WATERMARK\n${next}\n`);
    }
    return ok('0 0 {"orderId":"x"}\n');
  });
  return { calls, bench };
};
const receiving = (within: number) =>
  scenario([
    {
      kind: 'receive',
      says: 'Wait.',
      service: 'redpanda',
      topic: 'order.placed',
      within,
      match: { orderId: 'x' },
    },
  ]);

test('a receive step looks again at a partition row that is not ready yet, and fails at its limit with the row it saw', async (t) => {
  const ctx = {
    root: tempProject(t),
    manifest: { mocks: {} },
    file: 'f.json',
    door: {},
    secrets: [],
    dir: tempProject(t),
  };
  const ready = rpk([null, '0 - - [] 0 -', '0 0 0 [0] 0 1']);
  const ok1 = await playScenario({ ...ctx, bench: ready.bench }, 'a', receiving(10));
  assert.equal(ok1.ok, true, JSON.stringify(ok1.steps));
  const unready = rpk([null, '0 - - [] 0 -']);
  const late = await playScenario({ ...ctx, bench: unready.bench }, 'b', receiving(1));
  assert.equal(late.ok, false);
  const text = readFileSync(join(ctx.dir, 'b', 'step-1.json'), 'utf8');
  assert.match(text, /a partition row was not in the expected form \(0 - - \[\] 0 -\)/);
});

test('a row that is wrong before the scenario starts still fails at once', async (t) => {
  const ctx = {
    root: tempProject(t),
    manifest: { mocks: {} },
    file: 'f.json',
    door: {},
    secrets: [],
    dir: tempProject(t),
  };
  const { bench } = rpk(['0 - - [] 0 -']);
  const r = await playScenario({ ...ctx, bench }, 'c', receiving(10));
  assert.equal(r.ok, false);
  assert.equal(r.steps[0]?.['label'], 'start');
});

test('a body nested 100,000 deep, in a mock journal or in anything a step saw, cannot overflow the stack: it is not kept, or it is replaced', (t) => {
  const deepText = `${'['.repeat(30000)}${']'.repeat(30000)}`;
  const root = tempProject(t);
  const bench = benchOf(() =>
    ok(
      JSON.stringify({
        requests: [
          {
            request: { method: 'POST', url: '/v1/x', body: deepText, loggedDate: 1 },
            response: { status: 200, body: deepText },
          },
        ],
      }),
    ),
  );
  const kept = keepCalls(
    {
      bench,
      root,
      manifest: { mocks: { payments: { service: 'app', port: 1 } } },
      file: 'f.json',
      dir: join(root, 'c'),
      secrets: [],
    },
    's',
  );
  assert.equal(dig(kept['payments'], 'n'), 1);
  assert.deepEqual(
    dig(
      parsed(readFileSync(join(root, 'c', 's', 'calls-payments.json'), 'utf8'), isList),
      '0',
      'response',
    ),
    null,
  );
  const deep = range(100000).reduce((inner) => ({ a: inner }), {});
  assert.match(JSON.stringify(scrub(deep)), /too deep/);
  assert.match(JSON.stringify(redact({ list: [deep] })), /too deep/);
});
