// The steps that put the sources of the stack map together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { utimesSync } from 'node:fs';
import { join } from 'node:path';
import { formatStack } from '../src/stack/format';
import { scanStack, surveyStack } from '../src/stack/io/scan';
import { staleStack } from '../src/stack/io/stale';
import { joinAsyncApi } from '../src/stack/join/asyncapi';
import { attach, raise, RANK } from '../src/stack/join/attach';
import { joinCompose, joinWorkloads, ownerFolders } from '../src/stack/join/deploy';
import { candidateOf, joinKeys, keyEvidence } from '../src/stack/join/env';
import { join as joinSources } from '../src/stack/join/join';
import {
  byFileAndLine,
  listEntries,
  listFound,
  listNotChecked,
  listUnused,
} from '../src/stack/join/listed';
import { joinOpenApi, type Describing } from '../src/stack/join/openapi';
import { joinPackages } from '../src/stack/join/packages';
import { createRegistry, type Registry } from '../src/stack/join/registry';
import { tidy } from '../src/stack/join/tidy';
import { declaring } from '../src/stack/sources/declared';
import { newSeen } from '../src/stack/sources/seen';
import { put, tempProject } from './helpers';
import type { ManifestFile } from '../src/stack/findings';
import type { Service } from '../src/stack/readers/compose';
import type { Dependency } from '../src/stack/readers/read';
import type { Spec } from '../src/stack/readers/spec';
import type { Workload } from '../src/stack/readers/workloads';
import type { EnvKey } from '../src/stack/sources/declared';
import type { StackMap } from '../src/stack/stack-map';
import { first, must } from './guards';

const dep = (pkg: string, line = 1): Dependency => ({ pkg, line });
const manifest = (folder: string, deps: readonly Dependency[]): ManifestFile => ({
  file: folder === '.' ? 'package.json' : `${folder}/package.json`,
  folder,
  name: null,
  ecosystem: 'npm',
  deps,
});
const key = (name: string, folder = '.') => ({
  key: `${name.toUpperCase()}_URL`,
  line: 1,
  file: folder === '.' ? 'app.env' : `${folder}/app.env`,
  folder,
  name,
});
const service = (name: string, line: number, more: Partial<Service>): Service => ({
  name,
  line,
  image: undefined,
  imageLine: undefined,
  build: null,
  depends: [],
  ports: [],
  ...more,
});
const workload = (name: string, line: number): Workload => ({
  name,
  line,
  image: undefined,
  imageLine: 0,
});
const entries = (registry: Registry) =>
  listEntries(registry).map((each) => `${each.kind}:${each.name}@${each.folder}`);

test('the map as text', () => {
  const evidence = Array.from({ length: 14 }, (_, i) => ({ type: 'env', file: 'f', line: i }));
  const map: StackMap = {
    version: 1,
    note: '',
    inputs: [],
    built: [],
    entries: [{ kind: 'cache', name: 'redis', folder: '.', strength: 'weak', evidence }],
    candidates: [{ name: 'x', kind: 'cache', key: 'X_URL', folder: '.', file: 'app.env', line: 2 }],
    unused: [],
    notChecked: [],
    specs: [],
    unread: [
      { file: 'a', reason: 'why' },
      { file: 'b', more: 3 },
    ],
    unrecognised: [],
    links: [],
    skipped: ['dist'],
  };
  const text = formatStack(map).split('\n');
  assert.equal(
    text[1],
    `  redis  .  one source only  ${Array.from({ length: 12 }, (_, i) => `f:${i}`).join('  ')}  and 2 more`,
  );
  assert.deepEqual(text.slice(-4), [
    '  x  .  app.env:2',
    'could not read a: why',
    'and 3 more problems in b',
    'folders skipped by name: dist',
  ]);
  const none = formatStack({
    ...map,
    entries: [],
    candidates: Array.from({ length: 41 }, () => first(map.candidates)),
  });
  assert.match(none, /^no dependencies found\n/);
  assert.match(none, /\n {2}and 1 more \(all of them are in \.phaseproof\/stack\.json\)\n/);
});

test('the registry relates folders, and counts code only for its own folder', () => {
  const registry = createRegistry();
  const slot = registry.make('redis', 'api');
  assert.equal(registry.make('redis', 'api'), slot);
  assert.deepEqual(registry.find('redis', '.'), [slot]);
  assert.deepEqual(registry.find('redis', 'web'), []);
  assert.equal(registry.add(slot, { type: 'import', file: 'web/a.ts', line: 1 }), false);
  assert.equal(registry.add(slot, { type: 'compose', file: 'compose.yaml', line: 1 }), true);
  assert.equal(
    registry.add(slot, {
      type: 'package',
      file: 'base.txt',
      line: 1,
      root: 'api/requirements.txt',
    }),
    true,
  );
  assert.equal(
    registry.add(slot, {
      type: 'package',
      file: 'base.txt',
      line: 1,
      root: 'api/requirements.txt',
    }),
    true,
  );
  assert.equal(slot.evidence.size, 2);
});

test('a surer source overrules the kind, and attach makes an entry only when there is none', () => {
  const registry = createRegistry();
  const [attached] = attach(registry, {
    name: 'shop',
    folder: '.',
    evidence: [],
    kind: 'own service',
    rank: RANK.own,
    display: 'Shop',
  });
  const made = must(attached);
  raise(registry, made, { kind: 'cache', rank: RANK.known });
  assert.equal(registry.factsOf(made).kind, 'own service');
  const [redis] = attach(registry, {
    name: 'redis',
    folder: '.',
    evidence: [],
    kind: 'own service',
    rank: RANK.own,
  });
  assert.equal(registry.factsOf(must(redis)).kind, 'cache', 'the table overrules the file');
  assert.equal(attach(registry, { name: 'redis', folder: 'api', evidence: [] })[0], redis);
});

test('packages: imported ones make entries, the rest are listed', () => {
  const registry = createRegistry();
  const shop = first(
    declaring([manifest('.', [dep('pg'), dep('ioredis'), dep('stripe'), dep('openai')])]),
  );
  const seen = newSeen();
  seen.imports.set(first(shop.wanted), { file: 'a.ts', line: 4 });
  seen.imports.set(must(shop.wanted[3]), { file: 'a.ts', line: 5 });
  const lists = joinPackages(registry, [shop], seen);
  assert.deepEqual(entries(registry), ['database:postgres@.', 'outside API:openai@.']);
  assert.deepEqual(
    lists.unused.map((each) => each.package),
    ['ioredis', 'stripe'],
  );
  assert.equal(listEntries(registry)[1]?.contract?.source, 'sdk');
  seen.unchecked.add(shop);
  assert.equal(joinPackages(createRegistry(), [shop], seen).notChecked.length, 2);
});

test('a manifest owns the folders below it', () => {
  const owner = ownerFolders([
    manifest('.', []),
    manifest('services', []),
    manifest('services/api', []),
    manifest('a', []),
  ]);
  assert.equal(owner('services/api/k8s'), 'services/api');
  assert.equal(owner('services'), 'services');
  assert.equal(owner('web'), '.');
  assert.equal(owner('a'), 'a');
  assert.equal(owner('a/b'), 'a');
});

test('what is run makes entries: infrastructure by image, the rest only if it is ours', () => {
  const registry = createRegistry();
  const apps = {
    names: new Set<string>(),
    folders: new Set(['api']),
    ownerFolder: () => '.',
    envStems: new Set(['billing']),
  };
  const services = [
    service('cache', 2, { image: '${IMG:-redis:7}' }),
    service('api', 4, { build: { context: './api', line: 5 } }),
    service('mailer', 6, { build: { context: 'mail', line: 7 } }),
    service('proxy', 8, { image: 'nginx' }),
  ];
  const built = joinCompose(registry, apps, [{ file: 'compose.yaml', folder: '.', services }]);
  assert.deepEqual(built, [
    { service: 'api', file: 'compose.yaml', line: 4, context: 'api', app: true },
    { service: 'mailer', file: 'compose.yaml', line: 6, context: 'mail', app: false },
  ]);
  joinWorkloads(registry, apps, [
    {
      type: 'kubernetes',
      file: 'd.yaml',
      folder: '.',
      workloads: [workload('billing', 1), workload('other', 9)],
    },
  ]);
  assert.deepEqual(entries(registry), [
    'cache:redis@.',
    'own service:billing@.',
    'own service:mailer@.',
  ]);
  assert.equal(listEntries(registry)[0]?.service?.image, 'redis:7');
});

test('env keys confirm entries; the others stay candidates', () => {
  const registry = createRegistry();
  registry.make('redis', '.');
  const [redis, kafka] = [key('redis'), key('kafka')];
  const seen = newSeen();
  seen.uses.set(redis, { file: 'a.ts', line: 3 });
  assert.deepEqual([...joinKeys(registry, [redis, kafka], seen)], [redis]);
  assert.deepEqual(
    first(listEntries(registry)).evidence.map((each) => each.type),
    ['env', 'key-use'],
  );
  assert.equal(keyEvidence(kafka, undefined).length, 1);
  registry.make('kafka', 'api');
  assert.equal(
    joinKeys(registry, [kafka], seen).size,
    0,
    'an env file outside the folder of an entry says nothing about it',
  );
  assert.deepEqual(candidateOf(kafka, undefined), {
    name: 'kafka',
    kind: 'queue',
    key: 'KAFKA_URL',
    folder: '.',
    file: 'app.env',
    line: 1,
  });
});

const openapi: Spec = {
  type: 'openapi',
  title: 'Mailgun API',
  titleLine: 3,
  operations: [{ op: 'GET /a', line: 7 }],
};

test('an OpenAPI description joins the entry of its name, or the env key of its name', () => {
  const registry = createRegistry();
  const describing: Describing = {
    registry,
    seen: newSeen(),
    keysByName: new Map([['mailgun', [key('mailgun')]]]),
    confirmed: new Set<EnvKey>(),
  };
  assert.deepEqual(joinOpenApi(describing, { file: 'o.yaml', folder: '.' }, openapi), []);
  const [entry] = listEntries(registry);
  assert.deepEqual(entry?.operations, [{ op: 'GET /a', file: 'o.yaml', line: 7 }]);
  assert.deepEqual(entry?.contract, { source: 'spec', file: 'o.yaml' });
  assert.equal(describing.confirmed.size, 1);
  const none = joinOpenApi(
    { ...describing, registry: createRegistry(), keysByName: new Map<string, never[]>() },
    { file: 'o.yaml', folder: '.' },
    openapi,
  );
  assert.deepEqual(none, [
    { file: 'o.yaml', title: 'Mailgun API', type: 'openapi', operations: ['GET /a'] },
  ]);
  const elsewhere = createRegistry();
  elsewhere.make('mailgun', 'web');
  const other = { ...describing, registry: elsewhere, confirmed: new Set<EnvKey>() };
  assert.equal(
    joinOpenApi(other, { file: 'api/o.yaml', folder: 'api' }, openapi).length,
    1,
    'a service known elsewhere is not made from an env key',
  );
  assert.equal(other.confirmed.size, 0);
});

test('an AsyncAPI description makes a queue of each channel of a broker in use', () => {
  const spec: Spec = {
    type: 'asyncapi',
    title: 'Events',
    titleLine: 2,
    protocol: 'kafkas',
    channels: [{ name: 'paid', line: 9, operations: [{ op: 'publish', line: 10 }] }],
  };
  const at = { file: 'asyncapi.yaml', folder: '.', spec };
  const registry = createRegistry();
  assert.deepEqual(joinAsyncApi(registry, at, spec), [
    { file: 'asyncapi.yaml', title: 'Events', type: 'asyncapi', operations: ['paid'] },
  ]);
  const broker = registry.make('kafka', '.');
  registry.add(broker, { type: 'env', file: 'app.env', line: 1 });
  registry.add(broker, { type: 'compose', file: 'compose.yaml', line: 4 });
  assert.deepEqual(joinAsyncApi(registry, at, spec), []);
  const channel = listEntries(registry).find((each) => each.name === 'paid');
  assert.equal(channel?.via, 'kafka');
  assert.deepEqual(
    must(channel).evidence.map((each) => [each.type, each.line]),
    [
      ['spec', 9],
      ['broker', 4],
    ],
  );
});

test('entries are listed by kind, name and folder, and are strong with two kinds of file', () => {
  const registry = createRegistry();
  for (const [name, folder, kind] of [
    ['b', '.', 'cache'],
    ['a', 'z', 'cache'],
    ['a', '.', 'cache'],
    ['z', '.', 'database'],
  ] satisfies [string, string, string][]) {
    registry.learn(registry.make(name, folder), { kind, rank: 2 });
  }
  const slot = registry.make('z', '.');
  registry.add(slot, { type: 'compose', file: 'c', line: 1 });
  registry.add(slot, { type: 'kubernetes', file: 'k', line: 1 });
  assert.equal(listEntries(registry)[0]?.strength, 'weak', 'both say where it runs');
  registry.add(slot, { type: 'env', file: 'app.env', line: 1 });
  assert.equal(listEntries(registry)[0]?.strength, 'strong');
  assert.deepEqual(entries(registry), ['database:z@.', 'cache:a@.', 'cache:a@z', 'cache:b@.']);
  assert.deepEqual(
    [
      { file: 'b', line: 1 },
      { file: 'a', line: 2 },
      { file: 'a', line: 1 },
    ]
      .sort(byFileAndLine)
      .map((each) => `${each.file}${each.line}`),
    ['a1', 'a2', 'b1'],
  );
});

test('a package with no import still counts for an entry of its own folder', () => {
  const registry = createRegistry();
  registry.make('redis', '.');
  const row = (name: string, keyName: string, kind: string, folder = '.') => ({
    package: name,
    key: keyName,
    name: keyName,
    kind,
    folder,
    file: 'package.json',
    line: 2,
  });
  const lists = {
    unused: [
      row('ioredis', 'redis', 'cache'),
      row('pg', 'postgres', 'database'),
      row('redis', 'redis', 'cache', 'api'),
    ],
    notChecked: [row('x', 'y', 'cache')],
  };
  assert.deepEqual(
    listUnused(registry, lists).map((each) => each.package),
    ['pg', 'redis'],
  );
  assert.equal(listEntries(registry)[0]?.evidence[0]?.note, 'ioredis (no import found)');
  assert.deepEqual(listNotChecked(lists), [
    { package: 'x', kind: 'cache', name: 'y', folder: '.', file: 'package.json', line: 2 },
  ]);
});

test('problems are listed once each, and twenty to a file', () => {
  const many = Array.from({ length: 23 }, (_, i) => ({ file: 'a', reason: `r${i}` }));
  const listed = tidy([...many, first(many), { file: 'b', reason: 'r0' }]);
  assert.equal(listed.length, 22);
  assert.deepEqual(listed.slice(-2), [
    { file: 'b', reason: 'r0' },
    { file: 'a', more: 3 },
  ]);
});

test('the sources join into one map', () => {
  const found = declaring([manifest('.', [dep('pg')])]);
  const seen = newSeen();
  seen.imports.set(first(first(found).wanted), { file: 'a.ts', line: 1 });
  const joined = joinSources({
    declaring: found,
    keys: [key('database'), key('other')],
    appNames: new Set<string>(),
    composes: [],
    kubes: [],
    helms: [],
    specs: [],
    seen,
  });
  assert.deepEqual(
    joined.entries.map((each) => each.name),
    ['postgres'],
  );
  assert.deepEqual(
    joined.candidates.map((each) => each.name),
    ['database', 'other'],
  );
});

test('a scan, and whether its saved map is out of date', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"dependencies":{"pg":"1"}}');
  put(root, 'a.ts', "import 'pg'");
  const { stack, filesRead } = surveyStack(root);
  assert.equal(filesRead, 1);
  assert.deepEqual(stack, scanStack(root));
  assert.deepEqual(
    stack.entries.map((each) => each.name),
    ['postgres'],
  );
  assert.deepEqual(staleStack(root), { damaged: false, changed: [], deleted: [] });
  put(root, '.phaseproof/stack.json', JSON.stringify({ inputs: ['package.json', 'gone', 'a.ts'] }));
  const later = new Date(Date.now() + 60_000);
  utimesSync(join(root, 'package.json'), later, later);
  utimesSync(
    join(root, 'a.ts'),
    new Date(later.getTime() + 1000),
    new Date(later.getTime() + 1000),
  );
  assert.deepEqual(staleStack(root), {
    damaged: false,
    changed: ['a.ts', 'package.json'],
    deleted: ['gone'],
  });
  for (const saved of ['{', '{}', '{"inputs":["../x"]}']) {
    put(root, '.phaseproof/stack.json', saved);
    assert.equal(staleStack(root).damaged, true, saved);
  }
});

test('the unimported packages are put on their entries before the entries are listed', () => {
  const steps: string[] = [];
  const slot = { canon: 'redis', folder: '.', evidence: new Map() };
  const registry: Registry = {
    make: () => assert.fail('nothing is made here'),
    find: () => [slot],
    add: () => steps.push('add') > 0,
    all: () => (steps.push('list'), []),
    factsOf: () => ({ kind: '', rank: 0 }),
    learn: () => assert.fail('nothing is learned here'),
    has: () => assert.fail('nothing is looked up here'),
  };
  const unused = [
    {
      package: 'ioredis',
      kind: 'cache',
      key: 'redis',
      name: 'redis',
      folder: '.',
      file: 'package.json',
      line: 1,
    },
  ];
  assert.deepEqual(listFound(registry, { unused, notChecked: [] }), { entries: [], unused: [] });
  assert.deepEqual(steps, ['add', 'list']);
});
