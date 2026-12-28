import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { approvedProject, cliAsync, put, parsed } from './helpers';
import { benchOf } from './bench';
import { checkManifest } from '../src/sim';
import { yamlOf } from '../src/sim';
import { dig, checked } from './guards';
import { isRecord } from '../src/kernel';

const SPEC =
  'openapi: 3.0.3\npaths:\n  /v1/pay:\n    post:\n      responses:\n        "201":\n          content:\n            application/json:\n              examples:\n                ok:\n                  value: { id: p1, status: ok }\n';
const MODEL = {
  services: {
    app: {
      image: 'x',
      ports: [{ target: 3000, published: '3000' }],
      depends_on: { mongo: {}, job: {}, stub: {} },
      healthcheck: {},
    },
    mongo: { healthcheck: {} },
    job: { restart: 'no' },
    stub: { ports: [{ target: 4010, published: '4010' }], healthcheck: {} },
    cron: {},
  },
};
const asCompose = (model: unknown) =>
  benchOf((args) =>
    args.includes('config')
      ? { status: 0, stdout: JSON.stringify(model), stderr: '' }
      : { status: 1, stdout: '', stderr: 'unexpected' },
  );

function project(t: TestContext, entries: readonly object[] = []) {
  const root = approvedProject(t);
  put(
    root,
    '.phaseproof/stack.json',
    JSON.stringify({ entries, candidates: [{ key: 'PAY_API_KEY' }] }),
  );
  return root;
}
const written = (root: string) =>
  parsed(readFileSync(join(root, 'sim/sim.json'), 'utf8'), isRecord);

test('init reads the compose services through docker, picks the door and says what is missing', async (t) => {
  const root = project(t);
  put(root, 'docker-compose.yml', 'services: {}\n');
  const bench = asCompose(MODEL);
  const r = await bench.cliAsync(root, 'sim', 'init');
  assert.equal(r.code, 0, r.err);
  const m = written(root);
  assert.deepEqual(m['compose'], ['docker-compose.yml']);
  assert.deepEqual(dig(m, 'services', 'job'), { health: 'exit0' });
  assert.deepEqual(dig(m, 'services', 'mongo'), { health: 'healthcheck' });
  assert.deepEqual(dig(m, 'services', 'cron'), {});
  assert.deepEqual(
    m['door'],
    { app: 3000 },
    'the stub publishes 4010 but the app depends on it, so the door fronts only the app',
  );
  assert.match(r.out, /note: cron has no health check in docker-compose\.yml/);
  assert.match(r.out, /sim\/sim\.json: services\.cron\.health/);
  assert.deepEqual(
    checkManifest(m).map((p) => p.key),
    ['services.cron.health'],
  );
  const overlay = readFileSync(join(root, 'sim/compose.sim.yml'), 'utf8');
  assert.match(overlay, /networks:\n {2}sealed:\n {4}internal: true/);
  assert.doesNotMatch(overlay, /^\s+ports: \[(?!"127)/m);
});

test('the door in the overlay is the image and command the seal expects, with every dollar sign doubled for compose', async (t) => {
  const root = project(t);
  put(root, 'docker-compose.yml', 'services: {}\n');
  const bench = asCompose(MODEL);
  await bench.cliAsync(root, 'sim', 'init');
  const overlay = readFileSync(join(root, 'sim/compose.sim.yml'), 'utf8');
  assert.match(overlay, /image: "nginx:1\.30\.9-alpine3\.24-slim@sha256:[0-9a-f]{64}"/);
  assert.match(
    overlay,
    /DOOR_CONF: "events \{\} stream \{ resolver 127\.0\.0\.11 valid=5s; server \{ listen 3000; set \$\$up app:3000; proxy_pass \$\$up; \} \}"/,
  );
  assert.match(overlay, /printf '%s\\\\n' \\"\$\$DOOR_CONF\\"/);
  assert.match(overlay, /ports: \["127\.0\.0\.1::3000"\]/);
});

test('with no compose file the infrastructure comes from the stack map, pinned, and unknown kinds are named', async (t) => {
  const root = project(t, [
    { kind: 'database', name: 'postgres' },
    { kind: 'cache', name: 'redis' },
    { kind: 'database', name: 'cockroach' },
    { kind: 'outside API', name: 'billing' },
  ]);
  const r = await cliAsync(root, 'sim', 'init');
  assert.equal(r.code, 0, r.err);
  const m = written(root);
  assert.deepEqual(Object.keys(checked(m['services'], isRecord)), ['postgres', 'redis']);
  const overlay = readFileSync(join(root, 'sim/compose.sim.yml'), 'utf8');
  assert.match(overlay, /image: "postgres:17\.12-alpine"/);
  assert.match(overlay, /POSTGRES_PASSWORD: "sim"/);
  assert.match(r.out, /no image is known for cockroach/);
  assert.match(r.out, /billing is an outside API with no mock yet/);
  assert.match(r.out, /door is empty/);
});

test('--mock writes stubs from the spec and points the app at the mock in the overlay only', async (t) => {
  const root = project(t);
  put(root, 'docker-compose.yml', 'services: {}\n');
  put(root, 'openapi/pay.yaml', SPEC);
  const bench = asCompose(MODEL);
  const r = await bench.cliAsync(root, 'sim', 'init', '--mock', 'pay=openapi/pay.yaml@app.PAY_URL');
  assert.equal(r.code, 0, r.err);
  assert.match(
    readFileSync(join(root, 'sim/compose.sim.yml'), 'utf8'),
    /app:\n {4}networks: \["sealed"\]\n {4}environment:\n {6}PAY_URL: "http:\/\/mock-pay:8080"/,
  );
  assert.deepEqual(dig(written(root), 'mocks', 'pay'), {
    service: 'mock-pay',
    port: 8080,
    spec: 'openapi/pay.yaml',
    env: { app: 'PAY_URL' },
  });
  const stub = parsed(
    readFileSync(join(root, 'sim/mocks/pay/mappings/post-v1-pay.json'), 'utf8'),
    isRecord,
  );
  assert.deepEqual(stub['request'], { method: 'POST', urlPath: '/v1/pay' });
  assert.equal(dig(stub, 'response', 'status'), 201);
  assert.equal(
    readFileSync(join(root, 'docker-compose.yml'), 'utf8'),
    'services: {}\n',
    "the project's own compose file is not touched",
  );
});

test('a bad --mock or a spec that cannot be read writes nothing', async (t) => {
  const root = project(t);
  put(root, 'docker-compose.yml', 'services: {}\n');
  put(root, 'broken.yaml', 'paths:\n  /x: |\n    text\n');
  const bench = asCompose(MODEL);
  for (const [args, re] of [
    [['--mock', 'nonsense'], /usage: phaseproof sim init/],
    [['--mock', 'a=missing.yaml'], /not a file inside the project/],
    [['--mock', 'a=../x.yaml'], /not a file inside the project/],
    [['--mock', 'a=broken.yaml'], /cannot read broken\.yaml: block text/],
  ] satisfies [string[], RegExp][]) {
    const r = await bench.cliAsync(root, 'sim', 'init', ...args);
    assert.notEqual(r.code, 0);
    assert.match(r.err, re);
    assert.ok(!existsSync(join(root, 'sim/sim.json')), args.join(' '));
  }
});

test('docker that cannot read the compose file stops init before anything is written', async (t) => {
  const root = project(t);
  put(root, 'docker-compose.yml', 'services: [\n');
  const bench = benchOf(() => ({
    status: 1,
    stdout: '',
    stderr: 'yaml: line 1: did not find expected node',
  }));
  const r = await bench.cliAsync(root, 'sim', 'init');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /docker could not read docker-compose\.yml: yaml: line 1/);
  assert.ok(!existsSync(join(root, 'sim')));
});

test('init writes only inside sim/, and never an env file', async (t) => {
  const root = project(t);
  put(root, 'docker-compose.yml', 'services: {}\n');
  const bench = asCompose(MODEL);
  const before = new Set(readdirSync(root, { recursive: true, encoding: 'utf8' }));
  await bench.cliAsync(root, 'sim', 'init');
  const added = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (f) => !before.has(f) && !f.startsWith('.phaseproof'),
  );
  assert.ok(
    added.length > 0 &&
      added.every((f) => f === 'sim' || f.startsWith('sim/') || f.startsWith('sim\\')),
    added.join(),
  );
  assert.ok(!added.some((f) => /(^|[\\/])\.env/i.test(f)));
});

test('yamlOf writes plain keys, quotes the rest, and doubles a dollar sign', () => {
  assert.equal(yamlOf({ a: { 'b c': ['x$y'], d: 1 } }), 'a:\n  "b c": ["x$$y"]\n  d: 1\n');
});

test('a scanned key that is not a name stops init at the first mock, and only there', async (t) => {
  const root = project(t);
  put(root, '.phaseproof/stack.json', JSON.stringify({ entries: [], candidates: [{ key: 5 }] }));
  put(root, 'api.yaml', SPEC);
  await assert.rejects(cliAsync(root, 'sim', 'init', '--mock', 'pay=api.yaml'), TypeError);
  assert.equal(existsSync(join(root, 'sim/sim.json')), false);
  const plain = await cliAsync(root, 'sim', 'init');
  assert.equal(plain.code, 0, plain.err);
});
