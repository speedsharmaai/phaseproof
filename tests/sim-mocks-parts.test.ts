import { test } from 'node:test';
import assert from 'node:assert/strict';
import { propertyOf } from '../src/sim/scenarios/property';
import { scalar } from '../src/sim/scenarios/spec-value';
import { SpecError, parseSpec, onlineModel } from '../src/sim';
import { readFlow } from '../src/sim/scenarios/spec-flow';
import { parseMocks } from '../src/sim/environment/init-args';
import { fromCompose, fromStack } from '../src/sim/environment/init-services';
import { withMock, handNote } from '../src/sim/environment/init-mocks';
import { manifestOf, unmockedNotes } from '../src/sim/environment/init-files';
import { prettyManifest } from '../src/sim/environment/init-text';
import { stubsFromSpec } from '../src/sim/scenarios/stubs';
import { textValue } from '../src/kernel';
import { dig } from './guards';
import { manifestOf as simManifest } from './sim-calls';

test('a property is read from an object, and anything else has none', () => {
  assert.equal(propertyOf(null, 'a'), undefined);
  assert.equal(propertyOf(undefined, 'a'), undefined);
  assert.equal(propertyOf('ab', 'key'), undefined);
  assert.equal(propertyOf({ a: 1 }, 'a'), 1);
});

test('one value of a spec is a quoted or plain word, and what is not read says so', () => {
  assert.equal(scalar(' 12 '), 12);
  assert.equal(scalar("'it''s'"), "it's");
  assert.equal(scalar('"a\\qb"'), 'a\\qb');
  assert.equal(scalar('~'), null);
  assert.equal(scalar('false'), false);
  assert.throws(() => scalar('"open'), SpecError);
  assert.throws(() => scalar('|'), SpecError);
});

test('a [ ] or { } value is read to any depth, and one that does not close is refused', () => {
  assert.deepEqual(readFlow('{a: [1, "b,]", {c: d}], "e": }'), {
    a: [1, 'b,]', { c: 'd' }],
    e: null,
  });
  const depth = 20000;
  const inner = readFlow(`${'['.repeat(depth)}${']'.repeat(depth)}`);
  assert.equal(Array.isArray(inner), true);
  assert.throws(() => readFlow('[1, 2'), /a \[ that is never closed/);
  assert.throws(() => readFlow('{a: 1'), /a \{ that is never closed/);
  assert.throws(() => readFlow('[a] b'), /unexpected text after a value: b/);
});

test('a } where a list waits for an item is refused, where it was once read for ever', () => {
  for (const text of ['a: [}', 'a: [1, }', 'a: [[]}'])
    assert.throws(() => parseSpec(text), /unexpected text after a value: \}/);
});

test('deeply indented blocks are read without running out of stack', () => {
  const text = Array.from({ length: 5000 }, (_, i) => `${' '.repeat(i)}k:`).join('\n');
  assert.ok(dig(parseSpec(text), 'k'));
});

test('init reads --mock arguments in pairs and refuses anything else', () => {
  assert.deepEqual(parseMocks(['--mock', 'pay=a/b.yml@app.PAY_URL', '--mock', 'mail=m.json']), [
    { api: 'pay', spec: 'a/b.yml', service: 'app', envKey: 'PAY_URL' },
    { api: 'mail', spec: 'm.json', service: undefined, envKey: undefined },
  ]);
  assert.deepEqual(parseMocks([]), []);
  for (const args of [['--mock'], ['pay=a'], ['--mock', 'pay'], ['--mock', 'a b=c']])
    assert.throws(() => parseMocks(args), /usage: phaseproof sim init/);
});

test('init takes health, the door and notes from a compose file', () => {
  const drafted = fromCompose(
    {
      app: { healthcheck: {}, ports: [{ target: 3000, published: '1' }], depends_on: { db: {} } },
      db: { ports: [{ target: 5432, published: '2' }] },
      job: { restart: 'no' },
    },
    'compose.yml',
  );
  assert.deepEqual(drafted.services, [
    ['app', { health: 'healthcheck' }],
    ['db', {}],
    ['job', { health: 'exit0' }],
  ]);
  assert.deepEqual(drafted.door, [['app', 3000]]);
  assert.match(drafted.notes.join(), /^db has no health check in compose\.yml/);
  assert.throws(() => fromCompose({ app: null }, 'f'), TypeError);
});

test('init adds a service for each stack entry it has an image for', () => {
  const drafted = fromStack([
    { name: 'postgres', kind: 'database' },
    { name: 'zzz', kind: 'cache' },
    { name: 'redis', kind: 'library' },
    { name: '__proto__', kind: 'queue' },
  ]);
  assert.deepEqual(drafted.services, [['postgres', { health: 'healthcheck' }]]);
  assert.deepEqual(drafted.overlay[0]?.[1]['networks'], ['sealed']);
  assert.deepEqual(
    drafted.notes.map((note) => note.split(':')[0]),
    ['no image is known for zzz', 'no image is known for __proto__'],
  );
});

test('a mock is added to the overlay and the service that reads its address is told it', () => {
  const overlay = { app: { networks: ['sealed'], environment: { A: '1' } } };
  const mock = { api: 'pay', spec: 's', service: 'app', envKey: 'PAY_URL' };
  const added = withMock(overlay, mock);
  assert.deepEqual(added['app']?.['environment'], { A: '1', PAY_URL: 'http://mock-pay:8080' });
  assert.deepEqual(added['app']?.['depends_on'], { 'mock-pay': { condition: 'service_healthy' } });
  assert.deepEqual(added['mock-pay']?.['volumes'], ['./sim/mocks/pay:/home/wiremock:ro']);
  assert.deepEqual(overlay.app.environment, { A: '1' });
  assert.deepEqual(handNote(added, mock, 'c.yml'), []);
  assert.match(
    textValue(handNote({}, mock, undefined)[0]),
    /app is not a service of the simulation: point it at http:\/\/mock-pay:8080 by hand/,
  );
});

test('the manifest names the folder, and an outside API without a mock is noted', () => {
  const manifest = manifestOf({
    folder: 'My App!',
    file: undefined,
    overlay: {},
    services: {},
    door: {},
    mocks: [],
  });
  assert.deepEqual(manifest, {
    version: 1,
    name: 'my-app',
    overlay: 'sim/compose.sim.yml',
    services: {},
    door: {},
  });
  const bare = { folder: '!', file: undefined, overlay: {}, services: {}, door: {}, mocks: [] };
  assert.equal(dig(manifestOf(bare), 'name'), 'sim');
  assert.equal(
    prettyManifest({ a: 1, b: { c: [2] } }),
    '{\n  "a": 1,\n  "b": {\n    "c": [2]\n  }\n}\n',
  );
  const entries = [
    { name: 'pay', kind: 'outside API' },
    { name: 'mail', kind: 'outside API' },
    { name: 'db', kind: 'database' },
  ];
  assert.deepEqual(
    unmockedNotes(entries, [{ api: 'pay', spec: '', service: undefined, envKey: undefined }]).map(
      (note) => note.split(' ')[0],
    ),
    ['mail'],
  );
});

test('the online model opens the networks and passes each mock through, leaving the model it was given', () => {
  const model = {
    networks: { sealed: { internal: true, name: 'n' } },
    services: { m: { volumes: ['v'], image: 'w' }, app: { image: 'a' } },
  };
  const before = structuredClone(model);
  const online = onlineModel(
    model,
    { pay: 'https://x', mail: 'https://y' },
    simManifest({
      mocks: { pay: { service: 'm', port: 1 }, mail: { service: 'gone', port: 2 } },
    }),
  );
  assert.deepEqual(online, {
    networks: { sealed: { name: 'n' } },
    services: { m: { image: 'w', command: ['--proxy-all', 'https://x'] }, app: { image: 'a' } },
  });
  assert.deepEqual(model, before);
});

test('answers written as a list are read by their number, as an object of answers is', () => {
  assert.equal(propertyOf(['x'], '0'), 'x');
  const answer = { content: { 'application/json': { example: 'the 200th' } } };
  const responses = [...Array.from({ length: 200 }, () => null), answer];
  const [stub] = stubsFromSpec({ paths: { '/a': { get: { responses } } } });
  assert.equal(dig(stub?.mapping, 'response', 'jsonBody'), 'the 200th');
});
