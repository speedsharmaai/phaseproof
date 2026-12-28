import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { approvedProject, cli, cliAsync, put, tempProject } from './helpers';
import { MANIFEST, clone } from './sim-fake';
import { ManifestError, checkManifest, formatProblems } from '../src/sim';
import { loadManifest } from '../src/sim/io';
import { must } from './guards';
import { textValue, parseJson } from '../src/kernel';

const read = (rel: string) =>
  parseJson(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'));
const keys = (m: unknown) => checkManifest(m).map((p) => p.key);

test('the template, the orders example and a minimal manifest are valid', () => {
  assert.deepEqual(checkManifest(read('templates/sim.json')), []);
  assert.deepEqual(checkManifest(read('examples/orders/sim/sim.json')), []);
  assert.deepEqual(checkManifest(MANIFEST), []);
});

test('a service with no health check is refused, and the message names the service', () => {
  const m = { ...MANIFEST, services: { ...MANIFEST.services, worker: {} } };
  const [p] = checkManifest(m);
  assert.equal(p?.key, 'services.worker.health');
  assert.match(textValue(p?.message), /service "worker" has no health check/);
  assert.match(formatProblems([must(p)]), /^sim\/sim\.json: services\.worker\.health: /);
});

test('every other problem is reported with the key it is about', () => {
  const bad = (edit: object) => keys({ ...clone(MANIFEST), ...edit });
  assert.deepEqual(bad({ version: 2 }), ['version']);
  assert.deepEqual(bad({ name: 'has space' }), ['name']);
  assert.deepEqual(bad({ compose: ['../outside.yml'] }), ['compose']);
  assert.deepEqual(bad({ overlay: '/etc/x' }), ['overlay']);
  assert.deepEqual(bad({ timeoutSeconds: 0 }), ['timeoutSeconds']);
  assert.deepEqual(bad({ services: {} }), ['services', 'door.app']);
  assert.deepEqual(bad({ services: { app: { health: 'sometimes' } } }), ['services.app.health']);
  assert.deepEqual(
    bad({ services: { door: { health: 'healthcheck' }, app: { health: 'healthcheck' } } }),
    ['services.door'],
  );
  assert.deepEqual(bad({ door: {} }), ['door']);
  assert.deepEqual(bad({ door: { ghost: 80 } }), ['door.ghost']);
  assert.deepEqual(bad({ door: { app: 70000 } }), ['door.app']);
  assert.deepEqual(bad({ mocks: { pay: { service: 'ghost', port: 8080 } } }), [
    'mocks.pay.service',
  ]);
  assert.deepEqual(bad({ mocks: { pay: { service: 'app', port: 'x' } } }), ['mocks.pay.port']);
  assert.deepEqual(bad({ mocks: { pay: { service: 'app', port: 80, env: { ghost: 'URL' } } } }), [
    'mocks.pay.env.ghost',
  ]);
  assert.deepEqual(
    checkManifest([]).map((p) => p.key),
    ['sim.json'],
  );
});

test('two door entries cannot share a port, since the door listens on the service port', () => {
  const m = {
    ...MANIFEST,
    services: { ...MANIFEST.services, api: { health: 'healthcheck' } },
    door: { ...MANIFEST.door, api: 3000 },
  };
  assert.deepEqual(keys(m), ['door.api']);
});

test('loadManifest says what is wrong in words', (t) => {
  const root = tempProject(t);
  assert.throws(
    () => loadManifest(root),
    (e) =>
      e instanceof ManifestError &&
      /sim\/sim\.json was not found\. Run phaseproof sim init/.test(e.message),
  );
  put(root, 'sim/sim.json', '{ nope');
  assert.throws(() => loadManifest(root), /is not valid JSON/);
  put(root, 'sim/sim.json', JSON.stringify({ ...MANIFEST, services: { app: {} } }));
  assert.throws(
    () => loadManifest(root),
    /services\.app\.health: service "app" has no health check/,
  );
  put(root, 'sim/sim.json', JSON.stringify(MANIFEST));
  assert.equal(loadManifest(root).name, 'orders');
});

const listing = (root: string) =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((f) => !f.startsWith('.phaseproof'))
    .sort();

test('sim init while the phase is not approved exits non-zero, writes nothing and says why', async (t) => {
  const root = tempProject(t);
  cli(root, 'init');
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n');
  put(root, '.phaseproof/stack.json', JSON.stringify({ entries: [] }));
  const before = listing(root);
  const r = await cliAsync(root, 'sim', 'init');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /phase 01 is not approved/);
  assert.deepEqual(listing(root), before);
  assert.ok(!existsSync(join(root, 'sim')));
});

test('sim init refuses without a stack map, and never overwrites an existing sim/', async (t) => {
  const root = approvedProject(t);
  const early = await cliAsync(root, 'sim', 'init');
  assert.notEqual(early.code, 0);
  assert.match(early.err, /Run phaseproof stack first/);
  put(root, '.phaseproof/stack.json', JSON.stringify({ entries: [] }));
  put(root, 'sim/sim.json', 'mine');
  const r = await cliAsync(root, 'sim', 'init');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /sim\/ already exists, so nothing was written/);
  assert.equal(readFileSync(join(root, 'sim/sim.json'), 'utf8'), 'mine');
});

test('sim with no or an unknown subcommand prints the usage and does nothing', async (t) => {
  const root = approvedProject(t);
  for (const args of [['sim'], ['sim', 'fly'], ['sim', 'up', 'now']]) {
    const r = await cliAsync(root, ...args);
    assert.notEqual(r.code, 0);
    assert.match(r.err, /usage: phaseproof sim/);
  }
});
