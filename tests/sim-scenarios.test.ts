import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders, type IncomingMessage } from 'node:http';
import { readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkNoiseAgainst,
  checkScenario,
  formatScenarioProblems,
  ScenarioError,
} from '../src/sim';
import { loadScenarios } from '../src/sim/io';
import { checkManifest } from '../src/sim';
import { fill, getPath, pick, scrub } from '../src/sim';
import { benchOf } from './bench';
import { playScenario } from './sim-calls';
import { field, isRecord, setField, sha256, textValue } from '../src/kernel';
import { parsed, put, tempProject, waitFor } from './helpers';
import type { DockerResult } from '../src/sim';
import type { NoiseRule } from '../src/sim/environment/manifest-types';
import { first, last, must, portOf } from './guards';
import { manifestOf, type Context } from './sim-calls';

const read = (rel: string) =>
  parsed(readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8'), isRecord);
const CTX = {
  door: { app: 3000 },
  mocks: { payments: { service: 'mock-payments', port: 8080 } },
  services: { app: {}, redpanda: {}, rabbitmq: {}, 'mock-payments': {} },
  browser: undefined,
};
const MANIFEST = manifestOf({
  door: CTX.door,
  mocks: CTX.mocks,
  services: {
    app: { health: 'healthcheck' },
    redpanda: { health: 'healthcheck' },
    rabbitmq: { health: 'healthcheck' },
    'mock-payments': { health: 'healthcheck' },
  },
});
type Fields = Readonly<Record<string, unknown>>;
type Draft = {
  title?: string;
  why?: string;
  manual?: string[];
  steps: Record<string, unknown>[];
};

const get = (path: string, extra = {}) => ({
  kind: 'request',
  says: 'Ask for a page.',
  method: 'GET',
  path,
  ...extra,
});
const without = (object: object, key: string) =>
  Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));

const good = (): Draft => ({
  title: 'T',
  why: 'W',
  manual: ['Do it by hand.'],
  steps: [get('/health', { expect: { status: 200 } })],
});
const problems = (sc: unknown) =>
  formatScenarioProblems('sim/scenarios/x.json', checkScenario(sc, CTX));
// A change that takes a key away answers the new scenario. Any other changes the one it is given.
const make = (mutate: (draft: Draft) => unknown) => {
  const sc = good();
  const rebuilt = mutate(sc);
  return isRecord(rebuilt) ? rebuilt : sc;
};

const BAD = [
  ['no manual', (s) => without(s, 'manual'), /x\.json: file: manual: is missing/],
  ['no title', (s) => without(s, 'title'), /file: title: is missing/],
  ['no why', (s) => without(s, 'why'), /file: why: is missing/],
  [
    'a step without a sentence',
    (s) => delete first(s.steps)['says'],
    /step 1: says: needs one plain sentence/,
  ],
  [
    'an unknown step kind',
    (s) => setField(first(s.steps), 'kind', 'teleport'),
    /step 1: kind: must be one of/,
  ],
  [
    'a wait with no limit',
    (s) =>
      s.steps.push({
        kind: 'wait',
        says: 'Wait.',
        poll: get('/health', { says: undefined, expect: { status: 200 } }),
      }),
    /step 2: within: is missing/,
  ],
  [
    'a fixed sleep step',
    (s) => s.steps.push({ kind: 'sleep', says: 'Pause.', seconds: 5 }),
    /step 2: kind: a fixed sleep is not allowed/,
  ],
  [
    'a wait that is a fixed time',
    (s) =>
      s.steps.push({ kind: 'wait', says: 'Pause.', within: 5, seconds: 5, poll: get('/health') }),
    /step 2: kind: a fixed sleep is not allowed/,
  ],
  [
    'a sleep hidden in a command',
    (s) =>
      s.steps.push({ kind: 'run', says: 'Pause.', service: 'app', argv: ['sh', '-c', 'sleep 5'] }),
    /step 2: argv: a fixed sleep is not allowed/,
  ],
  [
    'a capture name used twice',
    (s) =>
      setField(
        s,
        'steps',
        [0, 1].map(() => get('/health', { capture: { name: 'a', pick: { code: 'status' } } })),
      ),
    /step 2: capture\.name: is used by an earlier capture/,
  ],
  [
    'a capture that keeps nothing',
    (s) => setField(first(s.steps), 'capture', { name: 'a', pick: {} }),
    /step 1: capture\.pick: must name 1 to 30 fields/,
  ],
  [
    'a reference to a capture never made',
    (s) => setField(first(s.steps), 'path', '/orders/{{placed.id}}'),
    /step 1: capture: a \{\{reference\}\} names a capture that no earlier step makes/,
  ],
  [
    'a run on a container outside the project',
    (s) => s.steps.push({ kind: 'run', says: 'Look.', service: 'pe-ci-garage', argv: ['ls'] }),
    /step 2: service: must be a service of this simulation/,
  ],
  [
    'a run on a name from the prototype chain',
    (s) => s.steps.push({ kind: 'run', says: 'Look.', service: 'constructor', argv: ['ls'] }),
    /step 2: service: must be a service of this simulation/,
  ],
  [
    'a run step that names a host command',
    (s) =>
      s.steps.push({
        kind: 'run',
        says: 'Look.',
        service: 'app',
        argv: ['ls'],
        command: 'rm -rf /',
      }),
    /step 2: keys: a key that is not part of this kind/,
  ],
  [
    'a run whose first argument is an option',
    (s) =>
      s.steps.push({ kind: 'run', says: 'Look.', service: 'app', argv: ['--privileged', 'ls'] }),
    /step 2: argv: must start with the name of a tool/,
  ],
  [
    'a path that leaves for another host',
    (s) => setField(first(s.steps), 'path', '//evil.test/x'),
    /step 1: path: must start with one "\/"/,
  ],
  [
    'a wait longer than the cap',
    (s) =>
      s.steps.push({
        kind: 'wait',
        says: 'Wait.',
        within: 9999,
        poll: get('/health', { says: undefined, expect: { status: 200 } }),
      }),
    /step 2: within: must be a whole number of seconds from 1 to 300/,
  ],
  [
    'more steps than the cap',
    (s) =>
      setField(
        s,
        'steps',
        Array.from({ length: 41 }, () => get('/health')),
      ),
    /file: steps: needs 1 to 40 steps/,
  ],
  [
    'a door that is not in sim.json',
    (s) => setField(first(s.steps), 'door', 'admin'),
    /step 1: door: must be a service listed under door/,
  ],
] satisfies [string, (draft: Draft) => unknown, RegExp][];

for (const [label, mutate, expected] of BAD) {
  test(`refused: ${label}`, () => assert.match(problems(make(mutate)), expected));
}

// The fake docker of a rig, keeping every command it was given.
type Answer = (args: readonly string[]) => DockerResult;

const listen = (onDocker: (answer: Answer) => unknown, answer: Answer) => {
  const asked: (readonly string[])[] = [];
  onDocker((args) => (asked.push(args), answer(args)));
  return asked;
};
// The mark at the start of a scenario is one look at the broker; the next one is the step waiting.
const looked = (asked: readonly (readonly string[])[]) =>
  waitFor(
    () => asked.filter((args) => args.includes('describe')).length > 1,
    10000,
    'a second look at the broker',
  );

test('a topic name that starts with "-" or is not a plain Kafka name is refused, naming the step', () => {
  for (const topic of ['-x', '--help', '.', '..', 'a b', '', 'x'.repeat(250), 'a;b'])
    assert.match(
      problems(
        make((s) =>
          s.steps.push({ kind: 'send', says: 'Send.', service: 'redpanda', topic, message: 'm' }),
        ),
      ),
      /step 2: topic: must be a plain Kafka topic name/,
      topic,
    );
  assert.equal(
    problems(
      make((s) =>
        s.steps.push({
          kind: 'send',
          says: 'Send.',
          service: 'redpanda',
          topic: 'order.placed_v-2',
          message: 'm',
        }),
      ),
    ),
    '',
  );
});

test('a good scenario and both shipped templates are accepted', () => {
  assert.deepEqual(checkScenario(good(), CTX), []);
  for (const file of ['templates/scenario.json', 'templates/scenarios/rabbitmq-roundtrip.json'])
    assert.deepEqual(checkScenario(read(file), CTX), [], file);
});

test('no message repeats text from the file, whichever field the text sits in', () => {
  const mark = 'MARKER_7f3a';
  const hostile = {
    title: 7,
    why: [mark],
    manual: [mark, 3],
    [mark]: 1,
    cleanup: mark,
    steps: [
      { kind: mark, says: mark },
      {
        kind: 'request',
        says: mark,
        method: mark,
        path: mark,
        door: mark,
        headers: { [mark]: 1 },
        expect: { status: mark, json: { [mark]: 1 } },
        capture: { name: mark, pick: { [mark]: mark } },
        [mark]: mark,
      },
      { kind: 'run', service: mark, argv: [mark, 1] },
      { kind: 'wait', within: mark, poll: { kind: mark } },
      mark,
      null,
    ],
  };
  const text = problems(hostile);
  assert.ok(text.split('\n').length > 10);
  assert.ok(!text.includes(mark));
});

test('a hostile scenario is checked in linear time and a deep or huge file is refused, not crashed on', (t) => {
  const big = {
    ...good(),
    steps: Array.from({ length: 40 }, () =>
      get('/x'.repeat(200), {
        expect: {
          status: 200,
          json: Object.fromEntries(
            Array.from({ length: 30 }, (_, i) => [`a${i}`, 'v'.repeat(500)]),
          ),
        },
      }),
    ),
  };
  const t0 = Date.now();
  checkScenario(big, CTX);
  assert.ok(Date.now() - t0 < 2000, 'a generous ceiling in seconds, not a benchmark');

  const root = tempProject(t);
  put(
    root,
    'sim/scenarios/deep.json',
    `{"title":"t","steps":[{"kind":"request","body":${'['.repeat(60000)}${']'.repeat(60000)}}]}`,
  );
  put(root, 'sim/scenarios/huge.json', JSON.stringify({ ...good(), why: 'x'.repeat(200 * 1024) }));
  put(root, 'sim/scenarios/Upper.json', JSON.stringify(good()));
  put(root, 'sim/scenarios/fine.json', JSON.stringify(good()));
  assert.throws(
    () => loadScenarios(root, MANIFEST),
    (e) =>
      e instanceof ScenarioError &&
      /deep\.json: file: is (nested too deeply|not valid JSON)/.test(e.message) &&
      /huge\.json: file: must be a plain file of at most 128 KB/.test(e.message) &&
      /Upper\.json: file: the name must be lower-case/.test(e.message) &&
      !/fine\.json/.test(e.message),
  );
});

test(
  'loadScenarios reads sorted files and refuses a link',
  { skip: process.platform === 'win32' && 'links need privileges on Windows' },
  (t) => {
    const root = tempProject(t);
    put(root, 'sim/scenarios/b.json', JSON.stringify(good()));
    put(root, 'sim/scenarios/a.json', JSON.stringify(good()));
    assert.deepEqual(
      loadScenarios(root, MANIFEST).map((s) => s.name),
      ['a', 'b'],
    );
    put(root, 'elsewhere.json', JSON.stringify(good()));
    symlinkSync(join(root, 'elsewhere.json'), join(root, 'sim/scenarios/c.json'));
    assert.throws(() => loadScenarios(root, MANIFEST), /c\.json: file: must be a plain file/);
  },
);

test('noise rules in sim.json: one scenario, one capture, one field; a wildcard or a whole-capture rule is refused when the file is read', () => {
  const rule = (extra: object) => ({
    version: 1,
    name: 'x',
    services: { app: { health: 'healthcheck' } },
    door: { app: 3000 },
    noise: [{ scenario: 'a', capture: 'c', field: 'id', rule: 'any-id', ...extra }],
  });
  assert.deepEqual(checkManifest(rule({})), []);
  for (const bad of [
    { field: '*' },
    { field: '' },
    { field: 'a.b' },
    { field: ['id'] },
    { capture: '*' },
    { capture: '' },
    { scenario: '*' },
    { rule: 'ignore-all' },
    { by: 'x' },
  ])
    assert.ok(
      checkManifest(rule(bad)).some((p) => /^noise\.0/.test(p.key)),
      JSON.stringify(bad),
    );
  assert.ok(checkManifest({ ...rule({}), noise: 'all' }).some((p) => p.key === 'noise'));
  const twice = rule({});
  setField(twice, 'noise', [...twice.noise, { ...first(twice.noise), rule: 'ignore' }]);
  assert.match(
    checkManifest(twice)
      .map((p) => `${p.key} ${p.message}`)
      .join('\n'),
    /noise\.1 names the same scenario, capture and field as noise\.0/,
  );
});

test('noise rules are crossed with the scenarios: they must name a real capture and field, and not hide all of it', () => {
  const sc = good();
  setField(first(sc.steps), 'capture', {
    name: 'c',
    pick: { id: 'json.id', state: 'json.status' },
  });
  const found = [{ name: 'a', file: 'a.json', scenario: sc }];
  type Aimed = { readonly field: string; readonly capture?: string; readonly rule?: 'any-id' };
  const noise = (r: Aimed): NoiseRule => ({ scenario: 'a', capture: 'c', rule: 'ignore', ...r });
  const at = (rules: readonly Aimed[]) =>
    checkNoiseAgainst(manifestOf({ noise: rules.map(noise) }), found);
  assert.deepEqual(at([{ field: 'id' }]), []);
  assert.match(textValue(at([{ field: 'nope' }])[0]), /noise\.0\.field: is not one of the fields/);
  assert.match(
    textValue(at([{ capture: 'zzz', field: 'id' }])[0]),
    /noise\.0\.capture: names a capture that no scenario makes/,
  );
  assert.match(textValue(at([{ field: 'id' }, { field: 'state' }])[0]), /hides the whole capture/);
  assert.deepEqual(
    at([
      { field: 'id', rule: 'any-id' },
      { field: 'state', rule: 'any-id' },
    ]),
    [],
  );
});

test('fill, getPath and pick', () => {
  const caps = { placed: { id: 'o1', n: 3 } };
  assert.equal(fill('/orders/{{placed.id}}/x', caps), '/orders/o1/x');
  assert.equal(fill('{{placed.n}}', caps), 3);
  assert.deepEqual(fill({ a: ['{{placed.id}}'] }, caps), { a: ['o1'] });
  assert.throws(() => fill('{{nope.id}}', caps), /was not made/);
  assert.throws(() => fill('{{placed.zzz}}', caps), /did not keep this field/);
  assert.equal(getPath({ a: { b: 1 } }, 'a.b'), 1);
  assert.equal(getPath({}, '__proto__.polluted'), undefined);
  assert.equal(getPath({ a: 1 }, 'constructor'), undefined);
  assert.deepEqual(
    {
      ...pick(
        { json: { totalCents: 1001, id: 'x' } },
        { amount: { path: 'json.totalCents', format: 'cents' }, id: 'json.id', gone: 'json.zip' },
      ),
    },
    { amount: '10.01', id: 'x', gone: null },
  );
});

test('scrub replaces credential-looking keys and values and any known secret, wherever it sits in a string', () => {
  const got = scrub({ token: 'x', note: 'has hunter2-hunter2 inside', out: 'Bearer abcdef' }, [
    'hunter2-hunter2',
  ]);
  assert.deepEqual(got, { token: '<redacted>', note: 'has <redacted> inside', out: '<redacted>' });
});

type Hit = {
  readonly method: string | undefined;
  readonly url: string | undefined;
  readonly body: string;
  readonly headers: IncomingHttpHeaders;
};
type Reply = { readonly status?: number; readonly body?: unknown };
type Handler = (req: IncomingMessage, count: number) => Reply | void;

async function rig(t: TestContext, handler: Handler) {
  const hits: Hit[] = [];
  const server = createServer((req, res) => {
    const parts: string[] = [];
    req.on('data', (d) => parts.push(String(d)));
    req.on('end', () => {
      const body = parts.join('');
      hits.push({ method: req.method, url: req.url, body, headers: req.headers });
      const r = handler(req, hits.length) ?? { status: 200, body: {} };
      res
        .writeHead(r.status ?? 200, { 'content-type': 'application/json' })
        .end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const root = tempProject(t);
  const calls: (readonly string[])[] = [];
  // The fake a test hands over last answers.
  const fakes: Answer[] = [() => ({ status: 0, stdout: '', stderr: '' })];
  const bench = benchOf((args) => (calls.push(args), last(fakes)(args)));
  const ctx: Context = {
    bench,
    root,
    manifest: MANIFEST,
    file: join(root, 'rendered.json'),
    door: { app: portOf(server) },
    secrets: [],
    dir: join(root, 'cache'),
  };
  return { ctx, hits, calls, root, onDocker: (fn: Answer) => fakes.push(fn) };
}
const quick = (steps: readonly Fields[], extra: object = {}) => ({
  title: 'T',
  why: 'W',
  manual: ['m'],
  steps,
  ...extra,
});
const req = (path: string, extra = {}) => get(path, extra);

test('request steps pass and fail on status and body fields; a failed step stops the scenario and cleanup still runs', async (t) => {
  const { ctx, hits } = await rig(t, (r) =>
    r.url === '/bad'
      ? { status: 500, body: { error: 'x' } }
      : { body: { ok: true, n: { deep: 2 } } },
  );
  const ok = await playScenario(
    ctx,
    'ok',
    quick([req('/a', { expect: { status: 200, json: { ok: true, 'n.deep': 2 } } })]),
  );
  assert.equal(ok.ok, true);
  const out: string[] = [];
  const failing = await playScenario(
    ctx,
    'failing',
    quick([req('/bad', { expect: { status: 200 } }), req('/never')], {
      cleanup: [req('/cleanup')],
    }),
    (l) => out.push(l),
  );
  assert.deepEqual(
    failing.steps.map((s) => [s.ok, s['why']]),
    [
      [false, 'status'],
      [true, undefined],
    ],
  );
  assert.deepEqual(
    hits.map((h) => h.url),
    ['/a', '/bad', '/cleanup'],
  );
  assert.match(out.join('\n'), /FAIL step 1\..*\n\s+expected status 200, got 500/);
  const wrongField = await playScenario(
    ctx,
    'field',
    quick([req('/a', { expect: { json: { ok: false } } })]),
  );
  assert.equal(wrongField.steps[0]?.['why'], 'field');
});

test('each request opens its own connection, so one the app closed between two steps is never used again', async (t) => {
  const ports = new Set();
  const { ctx, hits } = await rig(t, (r) => void ports.add(r.socket.remotePort));
  const result = await playScenario(
    ctx,
    'x',
    quick([req('/a'), req('/b'), req('/c', { headers: { Connection: 'keep-alive' } })]),
    () => {},
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(
    hits.map((h) => h.headers.connection),
    ['close', 'close', 'keep-alive'],
    'a scenario can still ask for its own',
  );
  assert.equal(ports.size, 3);
});

test('a capture feeds the next request, and what each step saw is kept with a hash and no body in the result', async (t) => {
  const { ctx, hits } = await rig(t, (r) =>
    r.method === 'POST'
      ? {
          status: 201,
          body: { id: 'abc', token: 'sk-live-0123456789abcdef', note: 'swordfish99 here' },
        }
      : { body: { id: 'abc' } },
  );
  setField(ctx, 'secrets', ['swordfish99']);
  const post = {
    kind: 'request',
    says: 'Place.',
    method: 'POST',
    path: '/orders',
    headers: { 'Idempotency-Key': 'k1' },
    body: { a: 1 },
    capture: { name: 'placed', pick: { id: 'json.id' } },
  };
  const result = await playScenario(
    ctx,
    'flow',
    quick([post, req('/orders/{{placed.id}}', { expect: { json: { id: '{{placed.id}}' } } })]),
  );
  assert.equal(result.ok, true);
  assert.equal(first(hits).headers['idempotency-key'], 'k1');
  assert.equal(first(hits).headers['content-type'], 'application/json');
  assert.equal(must(hits[1]).url, '/orders/abc');
  const text = readFileSync(join(ctx.dir, 'flow', 'step-1.json'), 'utf8');
  assert.equal(sha256(text), first(result.steps)['hash']);
  assert.doesNotMatch(text, /sk-live|swordfish99/);
  assert.equal(JSON.parse(text).capture.id, 'abc');
  assert.doesNotMatch(JSON.stringify(result), /abc"|token|swordfish/);
});

test('an answer over the cap, an unreachable door and a path that fills in badly fail the step with a short reason', async (t) => {
  const { ctx } = await rig(t, () => ({ body: 'x'.repeat(300 * 1024) }));
  assert.equal(
    (await playScenario(ctx, 'big', quick([req('/big')]))).steps[0]?.['why'],
    'too-large',
  );
  assert.equal(
    (await playScenario({ ...ctx, door: { app: 1 } }, 'down', quick([req('/x')]))).steps[0]?.[
      'why'
    ],
    'unreachable',
  );
  const bad = quick([
    { ...req('/a'), capture: { name: 'c', pick: { v: 'json.v' } } },
    req('/{{c.v}}'),
  ]);
  const { ctx: c2 } = await rig(t, () => ({ body: { v: '/evil.test/x' } }));
  assert.equal((await playScenario(c2, 'path', bad)).steps[1]?.['why'], 'path');
});

test('wait polls until the condition holds, and gives up at its limit', async (t) => {
  const { ctx, hits } = await rig(t, (r, n) => ({ body: { ready: n >= 3 } }));
  const poll = req('/ready', { says: undefined, expect: { json: { ready: true } } });
  const ok = await playScenario(
    ctx,
    'w',
    quick([{ kind: 'wait', says: 'Wait.', within: 20, every: 1, poll }]),
  );
  assert.equal(ok.ok, true);
  assert.equal(hits.length, 3);
  const { ctx: never } = await rig(t, () => ({ body: { ready: false } }));
  const late = await playScenario(
    never,
    'w',
    quick([{ kind: 'wait', says: 'Wait.', within: 1, poll }]),
  );
  assert.equal(late.steps[0]?.['why'], 'timeout');
});

test('run steps go to one compose exec of one named service, with the arguments as a list', async (t) => {
  const { ctx, calls, onDocker } = await rig(t, () => ({}));
  onDocker(() => ({ status: 3, stdout: 'hello world', stderr: '' }));
  const step = {
    kind: 'run',
    says: 'Say.',
    service: 'app',
    argv: ['echo', '; rm -rf /', '$(id)'],
    expect: { exit: 3, output: { contains: 'hello' } },
  };
  assert.equal((await playScenario(ctx, 'r', quick([step]))).ok, true);
  const args = last(calls);
  assert.deepEqual(args.slice(0, 3), ['compose', '-p', args[2]]);
  assert.deepEqual(args.slice(args.indexOf('exec')), [
    'exec',
    '-T',
    'app',
    'echo',
    '; rm -rf /',
    '$(id)',
  ]);
  assert.equal(
    (await playScenario(ctx, 'r', quick([{ ...step, expect: { exit: 0 } }]))).steps[0]?.['why'],
    'exit',
  );
  onDocker(() => ({
    status: 127,
    stdout: '',
    stderr: 'exec: "rabbitmqadmin": executable file not found',
  }));
  const missing = await playScenario(ctx, 'r', quick([{ ...step, argv: ['rabbitmqadmin'] }]));
  assert.equal(missing.steps[0]?.['why'], 'no-tool');
  assert.ok(
    calls.every((a) => a[0] === 'compose'),
    'nothing ran outside docker compose',
  );
});

test('the called step counts the mock journal by method, path and body, and a count that is not met fails', async (t) => {
  const { ctx, onDocker } = await rig(t, () => ({}));
  const entry = (method: string, url: string, body: object) => ({
    request: { method, url, body: JSON.stringify(body) },
  });
  onDocker(() => ({
    status: 0,
    stdout: JSON.stringify({
      requests: [
        entry('POST', '/v1/charges', { order_id: 'a' }),
        entry('POST', '/v1/charges?x=1', { order_id: 'a' }),
        entry('POST', '/v1/charges', { order_id: 'b' }),
        entry('GET', '/v1/charges', {}),
      ],
    }),
    stderr: '',
  }));
  const step = (count: number, body?: object) => ({
    kind: 'called',
    says: 'Count.',
    api: 'payments',
    method: 'POST',
    path: '/v1/charges',
    count,
    ...(body ? { body } : {}),
  });
  assert.equal((await playScenario(ctx, 'c', quick([step(3)]))).ok, true);
  assert.equal((await playScenario(ctx, 'c', quick([step(2, { order_id: 'a' })]))).ok, true);
  const wrong = await playScenario(ctx, 'c', quick([step(1, { order_id: 'a' })]));
  assert.deepEqual([wrong.steps[0]?.['why'], wrong.ok], ['count', false]);
});

// A broker with partitions: topics[name][partition] is the list of messages, and the offset is the index.
type Topics = Readonly<Record<string, readonly (readonly object[])[]>>;

function broker(topics: Topics, { describeFails }: { readonly describeFails?: string } = {}) {
  return (args: readonly string[]) => {
    const ok = (stdout: string) => ({ status: 0, stdout, stderr: '' });
    const topic = must(
      args.includes('describe')
        ? args[args.indexOf('describe') + 1]
        : args[args.indexOf('consume') + 1],
    );
    if (!args.includes('describe') && !args.includes('consume')) return ok('');
    if (describeFails) return { status: 1, stdout: '', stderr: describeFails };
    const parts = topics[topic];
    if (args.includes('describe'))
      return ok(
        `PARTITION  LEADER  EPOCH  REPLICAS  LOG-START-OFFSET  HIGH-WATERMARK\n${(parts ?? []).map((m, p) => `${p}          0       1      [0]       0                 ${m.length}`).join('\n')}\n`,
      );
    const p = Number(args[args.lastIndexOf('-p') + 1]);
    const from = Number(must(args[args.indexOf('--offset') + 1]).split(':')[0]);
    return ok(
      must(parts?.[p])
        .map((v, o) => ({ v, o }))
        .filter(({ o }) => o >= from)
        .map(({ v, o }) => `${p} ${o} ${JSON.stringify(v)}\n`)
        .join(''),
    );
  };
}
const rcv = (extra = {}) => ({
  kind: 'receive',
  says: 'Listen.',
  service: 'redpanda',
  topic: 'out',
  within: 1,
  ...extra,
});

test('send passes the message as one argument', async (t) => {
  const { ctx, calls } = await rig(t, () => ({}));
  const trap = '{"x":"\'; touch /tmp/pwned #"}';
  assert.equal(
    (
      await playScenario(
        ctx,
        's',
        quick([{ kind: 'send', says: 'Send.', service: 'redpanda', topic: 'in', message: trap }]),
      )
    ).ok,
    true,
  );
  const sent = last(calls).slice(last(calls).indexOf('exec'));
  assert.equal(sent.includes(trap), true);
  assert.match(must(sent[sent.indexOf('-c') + 1]), /^printf "%s\\n" "\$1" \| rpk topic produce/);
});

test('receive reads each partition from its own mark: old messages on one partition, a new one on another is found', async (t) => {
  const { ctx, onDocker } = await rig(t, () => ({}));
  const topics = { out: [[{ id: 'old0' }, { id: 'old1' }], [], [{ id: 'old2' }]] };
  onDocker(broker(topics));
  const step = rcv({
    within: 3,
    match: { id: 'new1' },
    capture: { name: 'm', pick: { count: 'count', id: 'value.id' } },
  });
  const first = await playScenario(ctx, 'rcv', quick([{ ...step, within: 1 }]));
  assert.equal(first.steps[0]?.['why'], 'no-message');
  const ran: string[] = [];
  const asked: (readonly string[])[] = [];
  onDocker((args) => {
    asked.push(args);
    if (args.includes('consume') && args.includes('-p'))
      ran.push(args[args.lastIndexOf('-p') + 1] + '@' + args[args.indexOf('--offset') + 1]);
    return broker(topics)(args);
  });
  const hook = quick([step]);
  const pending = playScenario(ctx, 'rcv', hook);
  await looked(asked);
  must(topics.out[1]).push({ id: 'new1' });
  assert.equal((await pending).ok, true);
  assert.deepEqual(ran, ['1@0:end']);
  assert.deepEqual(
    field(parsed(readFileSync(join(ctx.dir, 'rcv', 'step-1.json'), 'utf8'), isRecord), 'capture'),
    {
      count: 1,
      id: 'new1',
    },
  );
});

test("a message before a partition's mark never counts, and a partition added later reads from 0", async (t) => {
  const { ctx, onDocker } = await rig(t, () => ({}));
  const topics = { out: [[{ id: 'a' }], [{ id: 'b' }]] };
  const asked = listen(onDocker, broker(topics));
  const step = rcv({ within: 3, match: { id: 'late' } });
  const pending = playScenario(ctx, 'rcv', quick([step]));
  await looked(asked);
  topics.out.push([{ id: 'late' }]);
  assert.equal((await pending).ok, true);
  onDocker(broker({ out: [[{ id: 'late' }], []] }));
  const old = await playScenario(ctx, 'rcv2', quick([rcv({ match: { id: 'late' } })]));
  assert.equal(old.steps[0]?.['why'], 'no-message', 'it was there when the scenario began');
});

test('a topic missing at the start starts empty; any other broker error fails the scenario at its start', async (t) => {
  const { ctx, onDocker } = await rig(t, () => ({}));
  const topics: Record<string, { id: string }[][]> = {};
  const asked = listen(onDocker, broker(topics));
  const pending = playScenario(ctx, 'rcv', quick([rcv({ within: 3, match: { id: 'x' } })]));
  await looked(asked);
  setField(topics, 'out', [[{ id: 'x' }]]);
  assert.equal((await pending).ok, true);
  onDocker(broker({}, { describeFails: 'UNKNOWN_TOPIC_OR_PARTITION: no' }));
  assert.equal((await playScenario(ctx, 'rcv', quick([rcv()]))).steps[0]?.['why'], 'no-message');
  onDocker(broker({}, { describeFails: 'connection refused' }));
  const down = await playScenario(ctx, 'rcv', quick([rcv()]));
  assert.deepEqual(
    down.steps.map((s) => [s['label'], s['why']]),
    [['start', 'offsets']],
  );
});

test('a describe row that does not parse fails the scenario at its start, and a row for another partition is ignored', async (t) => {
  const { ctx, onDocker } = await rig(t, () => ({}));
  onDocker((args) => ({
    status: 0,
    stdout: args.includes('describe')
      ? 'PARTITION  LEADER  HIGH-WATERMARK\n0  0  [0]  0  oops\n'
      : '',
    stderr: '',
  }));
  const bad = await playScenario(ctx, 'rcv', quick([rcv()]));
  assert.deepEqual(
    bad.steps.map((s) => [s['label'], s['why']]),
    [['start', 'offsets']],
  );
  const topics: { out: { id: string }[][] } = { out: [[], []] };
  const inner = broker(topics);
  const asked = listen(onDocker, (args) =>
    args.includes('consume')
      ? { status: 0, stdout: '0 0 {"id":"x"}\n1 0 {"id":"y"}\n', stderr: '' }
      : inner(args),
  );
  const pending = playScenario(ctx, 'rcv', quick([rcv({ within: 2, match: { id: 'x' } })]));
  await looked(asked);
  must(topics.out[1]).push({ id: 'y' });
  assert.equal(
    (await pending).steps[0]?.['why'],
    'no-message',
    'a row that says partition 0 while partition 1 is read is not a message of partition 1',
  );
});

test('the stale-message repro: a scenario that publishes nothing does not pass on what an earlier scenario left', async (t) => {
  const { ctx, onDocker } = await rig(t, () => ({}));
  onDocker(broker({ out: [[{ orderId: 'old-1', status: 'paid' }]] }));
  const r = await playScenario(ctx, 'stale', quick([rcv({ match: { status: 'paid' } })]));
  assert.deepEqual(
    [r.ok, r.steps[0]?.['label'], r.steps[0]?.['why']],
    [false, 'step-1', 'no-message'],
  );
});

test('a million repeated braces are read in linear time', () => {
  const text = '{{'.repeat(500000) + '}}';
  const t0 = Date.now();
  assert.deepEqual(
    checkScenario({ ...good(), steps: [get('/x', { headers: { a: text } })] }, CTX).length > 0,
    false,
  );
  assert.equal(fill(text, {}), text);
  assert.ok(Date.now() - t0 < 5000);
});

test('a command that prints too much or runs too long fails the step', async (t) => {
  const { ctx, onDocker } = await rig(t, () => ({}));
  onDocker(() => ({ status: 1, stdout: '', stderr: '', cut: 'too-large' }));
  assert.equal(
    (
      await playScenario(
        ctx,
        'r',
        quick([{ kind: 'run', says: 'Say.', service: 'app', argv: ['yes'] }]),
      )
    ).steps[0]?.['why'],
    'too-large',
  );
});
