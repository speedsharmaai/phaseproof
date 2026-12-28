import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexSkills } from '../src/install/io';
import { canon, decode, formatStack, pythonImports } from '../src/stack';
import { staleStack } from '../src/stack/io';
import { Unreadable, parseDocs, parseYaml, entry, value, scalar, items } from '../src/stack';
import * as stack from '../src/stack';
import { readEnv } from '../src/stack';
import { reading, scanStack, scanStats } from './stack-calls';
import { asyncApi, entriesIn, isExpected, isStackFile, openApi, reasonIn } from './stack-calls';
import { field, isRecord, textValue } from '../src/kernel';
import { first, last, must, checked, isText, listOfKind } from './guards';

const readCompose = reading(stack.readCompose);
const readComposer = reading(stack.readComposer);
const readGemfile = reading(stack.readGemfile);
const readGoMod = reading(stack.readGoMod);
const readGradle = reading(stack.readGradle);
const readNpm = reading(stack.readNpm);
const readPom = reading(stack.readPom);
const readPyproject = reading(stack.readPyproject);
const readRequirements = reading(stack.readRequirements);
const readSpec = reading(stack.readSpec);
import { cli, gitProject, put, readAll, tempProject, range, slowest, parsed } from './helpers';
import { SOURCE_DIRS } from './places';

const FIXTURES = fileURLToPath(new URL('./fixtures/stacks/', import.meta.url));
const NAMES = ['node-orders', 'py-billing', 'next-chat'];
const expected = (name: string) =>
  parsed(readFileSync(join(FIXTURES, name, 'expected.json'), 'utf8'), isExpected);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
type Named = { readonly kind: string; readonly name: string };
const names = (r: { readonly entries: readonly Named[] }) => r.entries.map(pair);

function fixtureCopy(t: TestContext, name: string) {
  const root = tempProject(t);
  cpSync(join(FIXTURES, name), root, {
    recursive: true,
    filter: (src) => !/^\.env/.test(must(src.split(/[\\/]/).pop())),
  });
  const { envFile } = expected(name);
  writeFileSync(join(root, envFile), readFileSync(join(FIXTURES, name, 'env.fixture')));
  return root;
}

const pair = (e: Named) => `${e.kind}: ${e.name}`;

function checkLine(root: string, file: string, line: number) {
  const lines = readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n').split('\n');
  assert.ok(
    Number.isInteger(line) && line >= 1 && line <= lines.length,
    `${file}:${line} is past the end of the file`,
  );
  assert.ok(lines[line - 1]?.trim(), `${file}:${line} is a blank line`);
}

function stackOf(root: string) {
  const r = cli(root, 'stack');
  assert.equal(r.code, 0, r.err);
  const map = readFileSync(join(root, '.phaseproof/stack.json'), 'utf8');
  return { ...r, json: parsed(map, isStackFile) };
}

// What each fixture planted and how much of it was found, filled by the test of that fixture.
const found: number[] = [];
const planted: number[] = [];
const sum = (counts: readonly number[]) =>
  counts.reduce((total, count: number) => total + count, 0);

for (const name of NAMES) {
  test(`${name}: every planted entry is found, nothing else is a dependency, the decoy is listed apart`, (t) => {
    const want = expected(name);
    const root = fixtureCopy(t, name);
    const { out, err, json } = stackOf(root);
    const got = json.entries.map(pair).sort();
    const exp = want.entries.map(pair).sort();
    const gotCandidates = json.candidates.map((c) => ({
      name: c.name,
      evidence: [
        `${c.file}:${c.line}`,
        ...(c.use ? [`${must(c.use).file}:${must(c.use).line}`] : []),
      ].sort(),
    }));
    planted.push(exp.length + want.candidates.length);
    found.push(
      exp.filter((p) => got.includes(p)).length +
        want.candidates.filter((c) =>
          gotCandidates.some((g) => JSON.stringify(g) === JSON.stringify(c)),
        ).length,
    );
    assert.deepEqual(got, exp);
    for (const e of want.entries)
      assert.deepEqual(
        must(json.entries.find((x) => pair(x) === pair(e)))
          .evidence.map((x) => `${x.file}:${x.line}`)
          .sort(),
        e.evidence,
        `${pair(e)}: the exact lines`,
      );
    assert.deepEqual(gotCandidates, want.candidates);
    assert.deepEqual(
      json.unused.map((u) => u.package),
      want.unused,
    );
    for (const decoy of want.unused) {
      assert.ok(
        !json.entries.some((e) => e.evidence.some((x) => x.note?.startsWith(decoy))),
        `${decoy} is not evidence for any entry`,
      );
      assert.match(out, new RegExp(`installed, not used[^\\n]*\\n(?:.*\\n)*  ${decoy}\\b`));
    }
    assert.deepEqual(json.unread, []);
    assert.ok(
      json.entries.every((e) => e.strength === 'strong'),
      json.entries
        .filter((e) => e.strength !== 'strong')
        .map(pair)
        .join(', '),
    );

    const lines = [
      ...json.entries.flatMap((e) => [...e.evidence, ...(e.operations ?? [])]),
      ...json.unused,
    ];
    assert.ok(lines.length > 15);
    for (const x of lines) checkLine(root, x.file, x.line);
    const printed = out.split(/\s+/).filter((tok) => /^[^\s:]+:\d+$/.test(tok));
    assert.ok(printed.length >= json.entries.length);
    for (const tok of printed)
      checkLine(
        root,
        tok.slice(0, tok.lastIndexOf(':')),
        Number(tok.slice(tok.lastIndexOf(':') + 1)),
      );

    const everything = `${out}\n${err}\n${readAll(join(root, '.phaseproof'))}`;
    assert.ok(want.secrets.length >= 2);
    for (const secret of want.secrets) assert.ok(!everything.includes(secret), `${secret} leaked`);
    assert.ok(!everything.includes('hunter2') && !everything.includes('FAKE'));
  });

  test(`${name}: the same result with Windows line endings`, (t) => {
    const lf = fixtureCopy(t, name);
    const crlf = fixtureCopy(t, name);
    for (const e of readdirSync(crlf, { recursive: true, withFileTypes: true })) {
      if (!e.isFile()) continue;
      const file = join(e.parentPath ?? e.path, e.name);
      writeFileSync(file, readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
    }
    assert.deepEqual(stackOf(crlf).json, stackOf(lf).json);
  });
}

test('21 of 21 planted things are found across the three fixtures: 19 entries and 2 candidates', () => {
  const total = NAMES.reduce(
    (n, name) => n + expected(name).entries.length + expected(name).candidates.length,
    0,
  );
  assert.equal(
    NAMES.reduce((n, name) => n + expected(name).entries.length, 0),
    19,
  );
  assert.equal(total, 21);
  assert.equal(sum(planted), 21);
  assert.equal(sum(found), 21);
  console.log(`${sum(found)} of ${sum(planted)} planted entries and candidates found`);
});

test('env.fixture is never read as an env file, a real .env is', (t) => {
  const root = tempProject(t);
  put(root, 'env.fixture', 'GHOST_URL=http://ghost\n');
  assert.deepEqual(scanStack(root).entries, []);
  put(root, '.env', 'GHOST_URL=http://ghost\n');
  const got = scanStack(root);
  assert.deepEqual(got.entries, []);
  assert.deepEqual(
    got.candidates.map((c) => [c.name, c.key, c.file, c.line]),
    [['ghost', 'GHOST_URL', '.env', 1]],
  );
});

test('env files give key names only: connection-looking keys become entries, no value is kept', () => {
  assert.deepEqual(
    readEnv('# note\nA_URL=secret-1\nexport B_HOST = secret-2\n\nnot a pair\n c=3\n'),
    [
      { key: 'A_URL', line: 2 },
      { key: 'B_HOST', line: 3 },
      { key: 'c', line: 6 },
    ],
  );
  assert.ok(!JSON.stringify(readEnv('X_API_KEY=topsecret')).includes('topsecret'));
});

test('env key names map to the thing they name', () => {
  assert.equal(canon('PAYMENTS_API_URL'), 'payments');
  assert.equal(canon('PAYMENTS_API_KEY'), 'payments');
  assert.equal(canon('NEXT_PUBLIC_WS_URL'), 'websocket');
  assert.equal(canon('MONGO_URL'), 'mongodb');
  assert.equal(canon('KAFKA_BROKERS'), 'kafka');
  assert.equal(canon('chatApi'), 'chat');
  assert.equal(canon('postgresql'), 'postgres');
  assert.equal(canon('API_URL'), 'api');
});

test('generic and unmatched env keys do not become entries', (t) => {
  const root = tempProject(t);
  put(root, '.env', 'API_URL=x\nDATABASE_URL=x\nHOST=x\nPORT=1\nSECRET_TOKEN=x\n');
  assert.deepEqual(scanStack(root).entries, []);
});

test('the yaml reader reads maps, lists, quotes, comments and several documents, with line numbers', () => {
  const root = parseYaml(
    '# top\na: 1 # c\nb:\n  - x\n  - "y: z"\n  - k: v\n    m: \'it\'\'s\'\nc:\n- p\n- q\nd: [1, "2", three]\ne: {}\nf:\n  g: http://h:80/p\n',
  );
  assert.equal(scalar(value(root, 'a')), '1');
  assert.equal(entry(root, 'b')?.line, 3);
  const b = items(value(root, 'b'));
  assert.deepEqual(
    [scalar(b[0]), scalar(b[1]), scalar(value(b[2], 'k')), scalar(value(b[2], 'm'))],
    ['x', 'y: z', 'v', "it's"],
  );
  assert.deepEqual(items(value(root, 'c')).map(scalar), ['p', 'q']);
  assert.deepEqual(items(value(root, 'd')).map(scalar), ['1', '2', 'three']);
  assert.deepEqual(entriesIn(value(root, 'e')), []);
  assert.equal(scalar(value(value(root, 'f'), 'g')), 'http://h:80/p');
  assert.equal(entry(value(root, 'f'), 'g')?.line, 14);
  const docs = parseDocs('---\na: 1\n---\nb: 2\n---\nc: !!str x\n');
  assert.equal(entry(docs[0]?.node, 'a')?.line, 2);
  assert.equal(entry(docs[1]?.node, 'b')?.line, 4);
  assert.match(textValue(docs[2]?.error), /line 6/);
  assert.equal(parseYaml(''), null);
});

test('the yaml reader refuses what it does not understand, with the line', () => {
  for (const [text, line] of [
    ['a: !!map x\n', 1],
    ['a: &x *y\n', 1],
    ['a: *x\n', 1],
    ['a: !!str b\n', 1],
    ['a: {b: 1\n', 1],
    ['a:\n\tb: 1\n', 2],
    ['a: b: c\n', 1],
    ['a: b\n  continues\n', 2],
    ['a: "open\n', 1],
    ['a: [1, [2]\n', 1],
    ['- a\nb: 1\n', 2],
    ['just text\n', 1],
    ['? complex\n', 1],
  ] satisfies [string, number][]) {
    assert.throws(
      () => parseYaml(text),
      (e) => e instanceof Unreadable && e.message.startsWith(`line ${line}:`),
      text,
    );
  }
});

test('a file the scanner cannot read is named, and the rest is still mapped', (t) => {
  const root = tempProject(t);
  put(
    root,
    'docker-compose.yml',
    'services:\n  db:\n    image: postgres:16\n    command: !!str run\n',
  );
  put(root, 'other/docker-compose.yml', 'services:\n  cache:\n    image: redis:7\n');
  const r = cli(root, 'stack');
  assert.equal(r.code, 0);
  assert.match(r.out, /could not read docker-compose\.yml: line 4: a tag/);
  assert.match(r.out, /redis {2}\./);
  assert.ok(!/postgres/.test(r.out));
});

test('a Helm template and a JSON spec are named, not guessed', (t) => {
  const root = tempProject(t);
  put(
    root,
    'chart/templates/deploy.yaml',
    'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}\n',
  );
  put(root, 'openapi.json', '{"openapi":"3.0.0"}');
  const out = cli(root, 'stack').out;
  assert.match(out, /could not read chart\/templates\/deploy\.yaml: a Helm template/);
  assert.match(out, /could not read openapi\.json: JSON specs are not read/);
});

test('compose: services, images, ports, depends_on and the build context are read', () => {
  const got = readCompose(
    'services:\n  shop:\n    build: .\n    depends_on: [db, cache]\n  db:\n    image: "postgres:16"\n    ports:\n      - "5432:5432"\n  api:\n    build:\n      context: ./api\n    depends_on:\n      db:\n        condition: service_started\n',
  );
  assert.deepEqual(got[0], {
    name: 'shop',
    line: 2,
    image: undefined,
    imageLine: undefined,
    build: { context: '.', line: 3 },
    depends: ['db', 'cache'],
    ports: [],
  });
  assert.deepEqual(
    [got[1]?.image, got[1]?.imageLine, got[1]?.ports],
    ['postgres:16', 6, ['5432:5432']],
  );
  assert.deepEqual([got[2]?.build, got[2]?.depends], [{ context: './api', line: 10 }, ['db']]);
});

test('compose: the service built from the project is the app, another built service is an own service', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"name":"shop"}');
  put(
    root,
    'docker-compose.yml',
    'services:\n  shop:\n    build: .\n  billing:\n    build: ./billing\n',
  );
  const r = scanStack(root);
  assert.deepEqual(r.entries.map(pair), ['own service: billing']);
  assert.deepEqual(
    r.built.map((b) => [b.service, b.app]),
    [
      ['shop', true],
      ['billing', false],
    ],
  );
});

test('kubernetes and helm: workloads, infra images, disabled charts, own services only when an env key names them', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"name":"web"}');
  put(root, '.env', 'LEDGER_URL=x\n');
  put(
    root,
    'k8s/a.yaml',
    'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ledger\nspec:\n  template:\n    spec:\n      containers:\n        - name: c\n          image: reg.io/acme/ledger:1\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: sidecar\nspec:\n  template:\n    spec:\n      containers:\n        - image: reg.io/acme/sidecar:1\n---\napiVersion: batch/v1\nkind: CronJob\nmetadata:\n  name: sweep\nspec:\n  jobTemplate:\n    spec:\n      template:\n        spec:\n          containers:\n            - image: redis:7\n',
  );
  put(
    root,
    'values.yaml',
    'mongodb:\n  image: bitnami/mongodb:7\nkafka:\n  enabled: false\n  image:\n    repository: bitnami/kafka\n',
  );
  const r = scanStack(root);
  assert.deepEqual(r.entries.map(pair).sort(), [
    'cache: redis',
    'database: mongodb',
    'own service: ledger',
  ]);
  assert.deepEqual(
    must(r.entries.find((e) => e.name === 'ledger')).evidence.map(
      (x) => `${x.type}:${x.file}:${x.line}`,
    ),
    ['kubernetes:k8s/a.yaml:4', 'env:.env:1'],
  );
});

test('openapi and asyncapi: names, operations, and a spec that matches nothing is only noted', () => {
  const [api] = readSpec(
    'openapi: 3.0.0\ninfo:\n  title: Pay API\npaths:\n  /a:\n    get:\n      x: 1\n    parameters: []\n  /b/{id}:\n    post:\n      x: 1\n    delete:\n      x: 1\n',
  );
  assert.deepEqual([api?.type, api?.title, api?.titleLine], ['openapi', 'Pay API', 3]);
  assert.deepEqual(
    openApi(api).operations.map((o) => [o.op, o.line]),
    [
      ['GET /a', 6],
      ['POST /b/{id}', 10],
      ['DELETE /b/{id}', 12],
    ],
  );
  const [ev] = readSpec(
    'asyncapi: 2.6.0\ninfo:\n  title: Ev\nservers:\n  s:\n    protocol: kafka\nchannels:\n  a.b:\n    publish:\n      operationId: pub\n  c:\n    subscribe: {}\n',
  );
  const events = asyncApi(ev);
  assert.equal(events.protocol, 'kafka');
  assert.deepEqual(
    events.channels.map((c) => [c.name, c.line, c.operations.map((o) => o.op)]),
    [
      ['a.b', 8, ['publish pub']],
      ['c', 11, ['subscribe']],
    ],
  );
});

test('a spec with no matching dependency is listed apart, not as a dependency', (t) => {
  const root = tempProject(t);
  put(
    root,
    'api.yaml',
    'openapi: 3.0.0\ninfo:\n  title: Our Own API\npaths:\n  /x:\n    get:\n      x: 1\n',
  );
  put(
    root,
    'events.yaml',
    'asyncapi: 2.6.0\ninfo:\n  title: E\nservers:\n  s:\n    protocol: kafka\nchannels:\n  t:\n    publish: {}\n',
  );
  const r = scanStack(root);
  assert.deepEqual(r.entries, []);
  assert.deepEqual(
    r.specs.map((s) => s.file),
    ['api.yaml', 'events.yaml'],
  );
  assert.match(formatStack(r), /specs that match no dependency/);
});

test('the manifest readers return package names with their lines', () => {
  assert.deepEqual(
    readNpm(
      '{\n  "name": "n",\n  "dependencies": {\n    "a": "1",\n    "@s/b": "2"\n  },\n  "devDependencies": {\n    "c": "1"\n  }\n}\n',
    ),
    {
      name: 'n',
      deps: [
        { pkg: 'a', line: 4 },
        { pkg: '@s/b', line: 5 },
      ],
    },
  );
  assert.deepEqual(readNpm('{"dependencies":{"a":"1"}}').deps, [{ pkg: 'a', line: 1 }]);
  assert.throws(() => readNpm('{ nope'), Unreadable);
  assert.throws(() => readComposer('[]'), Unreadable);
  assert.deepEqual(
    readComposer('{\n "require": {\n  "php": ">=8",\n  "predis/predis": "^2"\n }\n}').deps.map(
      (d) => [d.pkg, d.line],
    ),
    [['predis/predis', 4]],
  );
  assert.deepEqual(
    readRequirements(
      '# c\nflask==2\n-r other.txt\nuvicorn[standard]>=0.3 ; python_version>"3"\nhttps://x/y.whl\nredis\nrequests # why\n',
      [],
    ).deps,
    [
      { pkg: 'flask', line: 2 },
      { pkg: 'uvicorn', line: 4 },
      { pkg: 'redis', line: 6 },
      { pkg: 'requests', line: 7 },
    ],
  );
  const py = readPyproject(
    '[project]\nname = "svc"\ndependencies = [\n  "pika>=1",\n  "redis",\n]\n[project.optional-dependencies]\ndev = ["pytest"]\n[tool.poetry.dependencies]\npython = "^3.11"\nhttpx = "^0.27"\n',
  );
  assert.deepEqual(
    [py.name, py.deps],
    [
      'svc',
      [
        { pkg: 'pika', line: 4 },
        { pkg: 'redis', line: 5 },
        { pkg: 'httpx', line: 11 },
      ],
    ],
  );
  assert.deepEqual(
    readPyproject('[project]\ndependencies = ["a", "b"]\n').deps.map((d) => d.pkg),
    ['a', 'b'],
  );
  assert.throws(() => readPyproject('[project]\ndependencies = dynamic\n'), Unreadable);
  assert.deepEqual(
    readGoMod(
      'module example.com/svc\n\ngo 1.22\n\nrequire (\n\tgithub.com/segmentio/kafka-go v0.4.47\n\tgolang.org/x/sys v0.1.0 // indirect\n)\nrequire github.com/lib/pq v1.10.9\n',
    ),
    {
      name: 'example.com/svc',
      deps: [
        { pkg: 'github.com/segmentio/kafka-go', line: 6 },
        { pkg: 'github.com/lib/pq', line: 9 },
      ],
    },
  );
  assert.deepEqual(
    readPom(
      '<project>\n<artifactId>app</artifactId>\n<dependencies>\n<dependency>\n  <groupId>org.apache.kafka</groupId>\n  <artifactId>kafka-clients</artifactId>\n</dependency>\n<!-- <dependency><groupId>x</groupId><artifactId>y</artifactId></dependency> -->\n<dependency><groupId>junit</groupId><artifactId>junit</artifactId><scope>test</scope></dependency>\n</dependencies>\n</project>\n',
    ),
    { name: 'app', deps: [{ pkg: 'org.apache.kafka:kafka-clients', line: 6 }] },
  );
  assert.deepEqual(
    readGradle(
      "dependencies {\n  implementation 'org.postgresql:postgresql:42.7.0'\n  implementation(\"com.rabbitmq:amqp-client:5.20.0\")\n  testImplementation 'junit:junit:4'\n}\n",
    ).deps,
    [
      { pkg: 'org.postgresql:postgresql', line: 2 },
      { pkg: 'com.rabbitmq:amqp-client', line: 3 },
    ],
  );
  assert.deepEqual(
    readGemfile("source 'https://rubygems.org'\ngem 'redis', '~> 5'\n  gem \"bunny\"\n").deps,
    [
      { pkg: 'redis', line: 2, dev: false, noRequire: false },
      { pkg: 'bunny', line: 3, dev: false, noRequire: false },
    ],
  );
});

const LANG_CASES = [
  [
    'npm',
    'package.json',
    '{"dependencies":{"kafkajs":"2"}}',
    'src/a.ts',
    "import { Kafka } from 'kafkajs';\n",
    'queue: kafka',
  ],
  [
    'npm',
    'package.json',
    '{"dependencies":{"ioredis":"5"}}',
    'src/a.js',
    "const R = require('ioredis');\n",
    'cache: redis',
  ],
  [
    'pip',
    'requirements.txt',
    'psycopg2-binary==2\n',
    'app/db.py',
    'import os\nimport psycopg2\n',
    'database: postgres',
  ],
  [
    'pip',
    'pyproject.toml',
    '[project]\ndependencies = ["pika"]\n',
    'app/q.py',
    'from pika import X\n',
    'queue: rabbitmq',
  ],
  [
    'go',
    'go.mod',
    'module m\nrequire github.com/nats-io/nats.go v1.0.0\n',
    'main.go',
    'import (\n\t"fmt"\n\tnats "github.com/nats-io/nats.go"\n)\n',
    'queue: nats',
  ],
  [
    'java',
    'pom.xml',
    '<project><dependencies><dependency><groupId>org.apache.kafka</groupId><artifactId>kafka-clients</artifactId></dependency></dependencies></project>',
    'src/main/java/A.java',
    'package a;\nimport org.apache.kafka.clients.producer.Producer;\n',
    'queue: kafka',
  ],
  [
    'gradle',
    'build.gradle',
    "dependencies {\n implementation 'redis.clients:jedis:5'\n}\n",
    'src/A.kt',
    'import redis.clients.jedis.Jedis\n',
    'cache: redis',
  ],
  [
    'php',
    'composer.json',
    '{"require":{"predis/predis":"^2"}}',
    'src/a.php',
    '<?php\nuse Predis\\Client;\n',
    'cache: redis',
  ],
  ['ruby', 'Gemfile', "gem 'bunny'\n", 'lib/q.rb', "require 'bunny'\n", 'queue: rabbitmq'],
] satisfies [string, string, string, string, string, string][];

for (const [lang, manifest, manifestText, source, sourceText, want] of LANG_CASES) {
  test(`${lang}: the first import line is found and tests and vendored folders are skipped`, (t) => {
    const root = tempProject(t);
    put(root, manifest, manifestText);
    put(
      root,
      source.replace(/(^|\/)([^/]+)$/, '$1a_test_first/$2').replace('a_test_first/', 'tests/'),
      sourceText,
    );
    put(root, 'vendor/x/' + source.split('/').pop(), sourceText);
    put(root, 'node_modules/x/' + source.split('/').pop(), sourceText);
    const r = scanStack(root);
    assert.deepEqual(r.entries, [], 'only a test and vendored folders import it');
    assert.equal(r.unused.length, 1);
    put(root, source, sourceText);
    const r2 = scanStack(root);
    assert.deepEqual(r2.entries.map(pair), [want]);
    const imp = must(first(r2.entries).evidence.find((x) => x.type === 'import'));
    assert.equal(imp.file, source);
    assert.equal(
      must(readFileSync(join(root, must(imp.file)), 'utf8').split('\n')[must(imp.line) - 1]).trim()
        .length > 0,
      true,
    );
    assert.equal(r2.entries[0]?.strength, 'weak', 'a package and its import alone are one source');
    assert.equal(r2.unused.length, 0);
  });
}

test('a package whose service the compose file declares is not "unused" even without an import line', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"dependencies":{"pg":"8"}}');
  put(root, 'docker-compose.yml', 'services:\n  db:\n    image: postgres:16\n');
  const r = scanStack(root);
  assert.deepEqual(r.unused, []);
  assert.deepEqual(
    r.entries.map((e) => [pair(e), e.strength, e.evidence.map((x) => x.type)]),
    [['database: postgres', 'strong', ['compose', 'package']]],
  );
});

test('a package alone is weak, and http clients are never dependencies', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"dependencies":{"pg":"8","axios":"1","got":"14"}}');
  put(root, 'index.js', "import pg from 'pg';\nimport axios from 'axios';\n");
  const r = scanStack(root);
  assert.deepEqual(
    r.entries.map((e) => [pair(e), e.strength]),
    [['database: postgres', 'weak']],
  );
  assert.deepEqual(
    r.unused.map((u) => u.package),
    ['got'],
  );
  assert.match(formatStack(r), /postgres {2}\. {2}one source only/);
});

test('two services of a monorepo stay two entries, each with its folder', (t) => {
  const root = tempProject(t);
  put(root, 'services/a/package.json', '{"name":"a","dependencies":{"ioredis":"5"}}');
  put(root, 'services/a/index.js', "require('ioredis');\n");
  put(root, 'services/b/package.json', '{"name":"b","dependencies":{"ioredis":"5"}}');
  put(root, 'services/b/src/index.js', "require('ioredis');\n");
  put(root, 'services/b/.env', 'REDIS_URL=x\n');
  put(root, 'docker-compose.yml', 'services:\n  cache:\n    image: redis:7\n');
  const r = scanStack(root);
  assert.deepEqual(
    r.entries.map((e) => [
      e.name,
      e.folder,
      e.evidence.map((x) => x.file).includes('services/b/.env'),
    ]),
    [
      ['redis', 'services/a', false],
      ['redis', 'services/b', true],
    ],
  );
  for (const e of r.entries) assert.ok(e.evidence.some((x) => x.file === 'docker-compose.yml'));
  assert.ok(
    must(must(r.entries[1]).evidence.find((x) => x.type === 'import')?.file).startsWith(
      'services/b/',
    ),
  );
});

test('a manifest of another language is "manifest not recognised", not guessed', (t) => {
  const root = tempProject(t);
  put(root, 'Cargo.toml', '[package]\nname = "x"\n');
  put(root, 'app/foo.csproj', '<Project/>');
  const out = cli(root, 'stack').out;
  assert.match(out, /manifest not recognised: Cargo\.toml/);
  assert.match(out, /manifest not recognised: app\/foo\.csproj/);
});

test('files over 1 MB and the skipped folders are not read', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', `{"dependencies":{"mongodb":"6"},"pad":"${'x'.repeat(1024 * 1024)}"}`);
  put(root, 'node_modules/p/package.json', '{"dependencies":{"mongodb":"6"}}');
  put(root, 'vendor/composer.json', '{"require":{"predis/predis":"2"}}');
  put(root, 'dist/docker-compose.yml', 'services:\n  db:\n    image: redis\n');
  put(root, '.git/config', '');
  const r = scanStack(root);
  assert.deepEqual([r.entries, r.unused], [[], []]);
  assert.deepEqual(r.unread, [
    { file: 'package.json', reason: 'it is larger than 1 MB, so it was not read' },
  ]);
});

test('an unreadable manifest is named and the scan goes on', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{ not json');
  put(root, 'requirements.txt', 'redis\n');
  put(root, 'a.py', 'import redis\n');
  const r = scanStack(root);
  assert.deepEqual(r.unread, [{ file: 'package.json', reason: 'not valid JSON' }]);
  assert.deepEqual(r.entries.map(pair), ['cache: redis']);
});

test('phaseproof stack: prints the map, writes stack.json, runs twice the same, and refuses only what it should', (t) => {
  const root = fixtureCopy(t, 'node-orders');
  const first = cli(root, 'stack');
  const second = cli(root, 'stack');
  assert.equal(first.code, 0);
  assert.equal(first.out, second.out);
  assert.equal(
    parsed(readFileSync(join(root, '.phaseproof/stack.json'), 'utf8'), isRecord)['version'],
    1,
  );
  assert.equal(cli(root, 'stack', 'extra').code, 1);
  const missing = cli(join(root, 'nope'), 'stack');
  assert.equal(missing.code, 1);
  assert.match(missing.err, /cannot read the project folder/);
  assert.equal(existsSync(join(root, 'nope')), false);
  const empty = tempProject(t);
  const e = cli(empty, 'stack');
  assert.equal(e.code, 0);
  assert.equal(e.out, 'no dependencies found');
  const blocked = tempProject(t);
  put(blocked, '.phaseproof', 'a file where the folder should be');
  const w = cli(blocked, 'stack');
  assert.equal(w.code, 1);
  assert.match(w.err, /the map above was not saved/);
  assert.match(w.out, /no dependencies found/);
});

test('stack.json holds names and positions only, so it is safe to commit', (t) => {
  const root = fixtureCopy(t, 'next-chat');
  stackOf(root);
  const text = readFileSync(join(root, '.phaseproof/stack.json'), 'utf8');
  assert.ok(!/postgres:\/\/|ws:\/\/|http:\/\/chat-api|sk_|SG\./.test(text));
  assert.deepEqual(staleStack(root), { damaged: false, changed: [], deleted: [] });
});

test('doctor warns once, naming stack.json and the changed file, when the map is older than an input', (t) => {
  const root = gitProject(t);
  cpSync(join(FIXTURES, 'node-orders', 'docker-compose.yml'), join(root, 'docker-compose.yml'));
  cpSync(join(FIXTURES, 'node-orders', 'package.json'), join(root, 'package.json'));
  assert.ok(!/stack\.json/.test(cli(root, 'doctor').out));
  assert.equal(cli(root, 'stack').code, 0);
  assert.ok(!/stack\.json/.test(cli(root, 'doctor').out));
  const later = new Date(Date.now() + 60_000);
  utimesSync(join(root, 'docker-compose.yml'), later, later);
  const warnings = cli(root, 'doctor')
    .out.split('\n')
    .filter((l) => /stack\.json/.test(l));
  assert.equal(warnings.length, 1);
  assert.match(
    textValue(warnings[0]),
    /^warn .*\.phaseproof\/stack\.json is older than docker-compose\.yml/,
  );
  utimesSync(join(root, 'package.json'), later, later);
  assert.match(
    cli(root, 'doctor').out,
    /older than (?:docker-compose\.yml|package\.json) and 1 more/,
  );
  const earlier = new Date(Date.now() - 60_000);
  for (const f of ['docker-compose.yml', 'package.json'])
    utimesSync(join(root, f), earlier, earlier);
  cli(root, 'stack');
  assert.ok(!/stack\.json/.test(cli(root, 'doctor').out));
});

test('the skill, the page template, kickoff and the docs say what the stack map is and what it writes', () => {
  const skill = read('skills/stack/SKILL.md');
  assert.match(skill, /^name: stack$/m);
  assert.match(skill, /phaseproof\.mjs" stack/);
  assert.match(skill, /phaseproof:explorer/);
  assert.match(skill, /docs\/stack\.md/);
  assert.match(skill, /templates\/stack\.md/);
  assert.match(skill, /never writes application code/i);
  assert.match(skill, /method, path/);
  const template = read('templates/stack.md');
  const heads = [...template.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(heads.slice(-3), [
    'Outside APIs and their contracts',
    'Installed, not used',
    'Not sure about',
  ]);
  assert.match(template, /\| Name \| What the code uses it for \| Where \|/);
  assert.match(read('skills/kickoff/SKILL.md'), /\/phaseproof:stack/);
  assert.match(read('docs/reference/commands.md'), /stack\.json/);
  assert.match(read('docs/reference/commands.md'), /docs\/stack\.md/);
  assert.match(read('PRIVACY.md'), /stack\.json/);
  assert.match(read('PRIVACY.md'), /docs\/stack\.md/);
  assert.ok(!codexSkills().some((s) => s.name === 'phaseproof-stack'));
  assert.match(read('docs/reference/commands.md'), /Codex.*phaseproof stack/s);
});

test('0.14.0 stays in the changelog, and the manifests are private', () => {
  assert.equal(parsed(read('package.json'), isRecord)['private'], true);
  assert.match(read('CHANGELOG.md').replace(/\r\n?/g, '\n'), /\n## 0\.14\.0 /);
});

test('"could not read" says the file, the line and a fixed reason, and never a word of the file', (t) => {
  const root = tempProject(t);
  put(
    root,
    'docker-compose.yml',
    'services:\n  api:\n    image: redis:7\n    environment:\n      - API_TOKEN="ab: COMPOSESEC14"\n',
  );
  put(
    root,
    'k8s/a.yaml',
    'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: x\nspec:\n  args:\n    - --requirepass="KubePa55: x"\n',
  );
  put(
    root,
    'other/docker-compose.yml',
    'services:\n  api:\n    environment:\n      - postgres://user:URLPASS77@host/db: z\n',
  );
  put(root, 'helm/values.yaml', 'a:\n  "key: SECRETKEY9": 1\n  b: &anchorSEC8 1\n');
  const r = cli(root, 'stack');
  assert.equal(r.code, 0);
  assert.match(r.out, /could not read docker-compose\.yml: line 5: /);
  assert.match(r.out, /could not read k8s\/a\.yaml: line 7: /);
  assert.match(r.out, /could not read other\/docker-compose\.yml: line 4: /);
  const all = `${r.out}\n${readAll(join(root, '.phaseproof'))}`;
  for (const secret of [
    'COMPOSESEC14',
    'KubePa55',
    'URLPASS77',
    'SECRETKEY9',
    'anchorSEC8',
    'API_TOKEN',
    'requirepass',
    'user:',
  ])
    assert.ok(!all.includes(secret), secret);
});

test('every reason the scanner gives is fixed words, whatever the file holds', () => {
  const secret = 'SECRETWORD42';
  for (const run of [
    () => parseYaml(`a: |${secret}\n`),
    () => parseYaml(`a: "${secret}\n`),
    () => parseYaml(`${secret}\n`),
    () => parseYaml(`"${secret}: x"y: 1\n`),
    () => parseYaml(`- ${secret}: [a, [b]\n`),
    () => parseYaml(`a: ${secret}: b\n`),
    () => parseYaml(`a: 1\na: ${secret}\n`),
    () => parseYaml(`a: [${secret}, {]\n`),
    () => readNpm(`{ ${secret}`),
    () => readComposer(`["${secret}"]`),
    () => readPyproject(`[project]\ndependencies = ${secret}\n`),
  ]) {
    try {
      run();
      assert.fail('should refuse');
    } catch (e) {
      assert.ok(e instanceof Unreadable);
      assert.match(e.message, /^(?:line \d+: [a-z"]|not valid|not a JSON)/);
      assert.ok(!e.message.includes(secret), e.message);
    }
  }
  assert.ok(!must(first(parseDocs(`--- ${secret}\na: 1\n`)).error).includes(secret));
});

test("a package's evidence line is inside the section that made it a dependency", () => {
  const text =
    '{\n  "scripts": {\n    "ws": "node ws-server.js"\n  },\n  "devDependencies": {\n    "pg": "8"\n  },\n  "dependencies": {\n    "mongodb": "6",\n    "pg": "8",\n    "ws": "8"\n  }\n}\n';
  assert.deepEqual(readNpm(text).deps, [
    { pkg: 'mongodb', line: 9 },
    { pkg: 'pg', line: 10 },
    { pkg: 'ws', line: 11 },
  ]);
  assert.deepEqual(readNpm('{\n "dependencies": { "mongodb": "6" }\n}').deps, [
    { pkg: 'mongodb', line: 2 },
  ]);
  assert.deepEqual(
    readNpm('{\n "dependencies": {\n  "a": { "ws": "1" },\n  "ws": "2"\n }\n}').deps,
    [
      { pkg: 'a', line: 3 },
      { pkg: 'ws', line: 4 },
    ],
  );
  assert.deepEqual(
    readNpm('{\n"x": ["dependencies"],\n "dependencies": {\n "q\\"r": "1"\n }\n}').deps,
    [{ pkg: 'q"r', line: 4 }],
  );
  assert.deepEqual(
    readComposer(
      '{\n "autoload": { "predis/predis": 1 },\n "require": {\n  "predis/predis": "2"\n }\n}',
    ).deps,
    [{ pkg: 'predis/predis', line: 4 }],
  );
  assert.deepEqual(
    readPom(
      '<project>\n<dependencyManagement><dependencies><dependency><groupId>a</groupId><artifactId>managed</artifactId></dependency></dependencies></dependencyManagement>\n<dependencies>\n<dependency>\n<groupId>b</groupId>\n<artifactId>real</artifactId>\n<exclusions><exclusion><groupId>c</groupId><artifactId>gone</artifactId></exclusion></exclusions>\n</dependency>\n</dependencies>\n</project>',
    ).deps,
    [{ pkg: 'b:real', line: 6 }],
  );
  assert.deepEqual(
    readGradle(
      'buildscript { dependencies { classpath "a:b:1" } }\ndependencies {\n  // implementation "c:d:1"\n  implementation "e:f:1"\n}\n',
    ).deps,
    [{ pkg: 'e:f', line: 4 }],
  );
  assert.deepEqual(readPyproject('[project]\ndependencies = [\n  # "ghost"\n  "pika",\n]\n').deps, [
    { pkg: 'pika', line: 4 },
  ]);
});

test('a package in scripts or devDependencies is not evidence for an entry', (t) => {
  const root = tempProject(t);
  put(
    root,
    'package.json',
    '{\n  "scripts": { "ws": "node ws-server.js" },\n  "devDependencies": { "pg": "8" },\n  "dependencies": { "ws": "8" }\n}\n',
  );
  put(root, 'index.js', "import { WebSocketServer } from 'ws';\n");
  const r = scanStack(root);
  assert.deepEqual(
    first(r.entries).evidence.map((x) => `${x.type} ${x.file}:${x.line}`),
    ['package package.json:4', 'import index.js:1'],
  );
});

test('what cannot be read is never dropped silently', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', `{"dependencies":{"mongodb":"6"},"pad":"${'x'.repeat(1024 * 1024)}"}`);
  put(
    root,
    'big/docker-compose.yml',
    `services:\n  db:\n    image: redis\n# ${'x'.repeat(1024 * 1024)}\n`,
  );
  put(root, 'bin/requirements.txt', 'redis\0\0\n');
  put(
    root,
    'two/docker-compose.yml',
    'services:\n  a:\n    image: redis:7\n---\nservices:\n  b:\n    image: mongo:7\n---\nservices:\n  c:\n    command: !!str x\n',
  );
  put(
    root,
    'k8s/a.yaml',
    'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: a\nspec:\n  template:\n    spec:\n      containers:\n        - image: nats:2\n---\napiVersion: v1\nkind: ConfigMap\ndata:\n  x: !!str text\n',
  );
  const r = scanStack(root);
  assert.deepEqual(r.unread.map((u) => u.file).sort(), [
    'big/docker-compose.yml',
    'bin/requirements.txt',
    'k8s/a.yaml',
    'package.json',
    'two/docker-compose.yml',
  ]);
  assert.match(
    textValue(reasonIn(must(r.unread.find((u) => u.file === 'bin/requirements.txt')))),
    /binary/,
  );
  assert.match(
    textValue(reasonIn(must(r.unread.find((u) => u.file === 'two/docker-compose.yml')))),
    /^line 11: /,
  );
  assert.deepEqual(names(r).sort(), ['cache: redis', 'database: mongodb', 'queue: nats']);
});

test('UTF-16 with a byte order mark and a UTF-8 BOM are decoded before reading', (t) => {
  const root = tempProject(t);
  writeFileSync(
    join(root, 'docker-compose.yml'),
    Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from('services:\r\n  db:\r\n    image: redis:7\r\n', 'utf16le'),
    ]),
  );
  const be = Buffer.from('services:\n  q:\n    image: nats:2\n', 'utf16le').swap16();
  mkdirSync(join(root, 'be'));
  writeFileSync(
    join(root, 'be/docker-compose.yml'),
    Buffer.concat([Buffer.from([0xfe, 0xff]), be]),
  );
  mkdirSync(join(root, 'bom'));
  writeFileSync(
    join(root, 'bom/package.json'),
    Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('{"dependencies":{"mongodb":"6"}}'),
    ]),
  );
  put(root, 'bom/a.js', "require('mongodb');\n");
  const r = scanStack(root);
  assert.deepEqual(r.unread, []);
  assert.deepEqual(names(r).sort(), ['cache: redis', 'database: mongodb', 'queue: nats']);
  assert.equal(decode(Buffer.from([0x61])), 'a');
});

test('every document of a YAML file is read, and a bad one is named', () => {
  const docs = parseDocs('---\na: 1\n---\n---\nb: 2\n--- c: 3\nd: 4\n---\ne: 5\n');
  assert.deepEqual(
    docs.map((d) => d.error ?? Object.keys(entriesIn(d.node).map((e) => e.key))[0]),
    ['0', '0', 'line 6: content after "---" on the same line', '0'],
  );
  assert.match(textValue(first(parseDocs('--- !tag\na: 1\n')).error), /same line/);
  assert.equal(first(parseDocs('--- # note\na: 1\n')).error, undefined);
});

test('a duplicate key and a complex key are "could not read", not a silent pick', () => {
  assert.throws(() => parseYaml('a: 1\nb: 2\na: 3\n'), /^.*line 3: a key that appears twice/);
  assert.throws(() => parseYaml('services:\n  db: {}\n  db: {}\n'), /line 3/);
  assert.throws(() => parseYaml('? a\n: b\n'), /line 1/);
  assert.throws(() => parseYaml('? a: 1\n'), /line 1/);
});

test('an env key alone is never an entry: framework prefixes go, the rest is a candidate', (t) => {
  const root = tempProject(t);
  put(
    root,
    '.env',
    [
      'NEXTAUTH_URL=x',
      'CALLBACK_URL=x',
      'CLIENT_URL=x',
      'CORS_ALLOWED_HOST=x',
      'LOCAL_HOST=x',
      'VITE_API_URL=x',
      'PUBLIC_SUPABASE_URL=x',
      'REACT_APP_STRIPE_API_KEY=x',
      'NEXT_PUBLIC_WS_URL=x',
      'EXPO_PUBLIC_API_URL=x',
      'NUXT_PUBLIC_API_BASE_URL=x',
    ].join('\n') + '\n',
  );
  put(
    root,
    'src/a.js',
    'const url = process.env.NEXTAUTH_URL;\nconst b = process.env.CLIENT_URL;\n',
  );
  const r = scanStack(root);
  assert.deepEqual(r.entries, []);
  assert.deepEqual(
    r.candidates.map((c) => c.name),
    [
      'nextauth',
      'callback',
      'client',
      'cors-allowed',
      'local',
      'supabase',
      'stripe',
      'websocket',
      'api-base',
    ],
  );
  assert.deepEqual(
    r.candidates.map((c) => c.line),
    [1, 2, 3, 4, 5, 7, 8, 9, 11],
  );
  assert.match(r.note, /Phase 07 and later read entries\[\] only/);
  assert.match(formatStack(r), /possible, from env key names only/);
  assert.equal(canon('PUBLIC_SUPABASE_URL'), 'supabase');
  assert.equal(canon('NUXT_PUBLIC_FOO_URL'), 'foo');
});

test('an env key confirms an entry found elsewhere and never makes one, even when a call uses it', (t) => {
  const root = tempProject(t);
  put(root, '.env', 'REDIS_URL=x\nTAX_API_URL=x\nCLIENT_URL=x\n');
  put(root, 'docker-compose.yml', 'services:\n  cache:\n    image: redis:7\n');
  put(
    root,
    'a.py',
    'import os\nbase = os.environ["TAX_API_URL"]\nrequests.get(os.environ["TAX_API_URL"])\nweb = os.environ["CLIENT_URL"]\n',
  );
  put(root, 'requirements.txt', 'requests\n');
  const r = scanStack(root);
  assert.deepEqual(names(r), ['cache: redis']);
  assert.deepEqual(
    r.candidates.map((c) => [c.name, must(c.use).line]),
    [
      ['tax', 2],
      ['client', 4],
    ],
  );
  assert.deepEqual(
    r.unused.map((u) => u.package),
    ['requests'],
  );
});

test('a key read near a call is no entry: own host, a static file, a log line, a message and a comment', (t) => {
  const root = tempProject(t);
  put(
    root,
    '.env',
    'NEXTAUTH_URL=x\nPUBLIC_URL=x\nSENTRY_DSN=x\nLOGGER_ENDPOINT=x\nOLD_API_URL=x\n',
  );
  put(
    root,
    'src/a.js',
    [
      'const s = await fetch(`${process.env.NEXTAUTH_URL}/api/auth/session`);',
      "const m = await fetch(process.env.PUBLIC_URL + '/manifest.json');",
      "console.log('fetch failed', process.env.SENTRY_DSN);",
      "logger.info({ endpoint: process.env.LOGGER_ENDPOINT, msg: 'requests' });",
      '// const old = await fetch(process.env.OLD_API_URL)',
    ].join('\n') + '\n',
  );
  const r = scanStack(root);
  assert.deepEqual(r.entries, []);
  assert.deepEqual(
    r.candidates.map((c) => [c.name, must(c.use).line]),
    [
      ['nextauth', 1],
      ['sentry', 3],
      ['logger', 4],
      ['old', 5],
    ],
  );
});

test('an OpenAPI file and an env key that name the same API agree on one entry, either alone does not', (t) => {
  const root = tempProject(t);
  put(
    root,
    'api.yaml',
    'openapi: 3.0.0\ninfo:\n  title: Pay API\npaths:\n  /x:\n    get:\n      x: 1\n',
  );
  assert.deepEqual(scanStack(root).entries, []);
  put(root, '.env', 'PAY_API_URL=x\n');
  const r = scanStack(root);
  assert.deepEqual(
    r.entries.map((e) => [pair(e), e.strength, e.evidence.map((x) => x.type)]),
    [['outside API: pay', 'strong', ['env', 'spec']]],
  );
  assert.deepEqual(r.candidates, []);
});

test('every manifest in a folder is searched for imports', (t) => {
  const root = tempProject(t);
  put(root, 'pyproject.toml', '[project]\nname = "svc"\ndependencies = ["fastapi"]\n');
  put(root, 'requirements.txt', 'redis\npsycopg2\n');
  put(root, 'app/main.py', 'import psycopg2\nimport redis\n');
  assert.deepEqual(names(scanStack(root)).sort(), ['cache: redis', 'database: postgres']);
});

test('dev sections and dev requirement files are never runtime', (t) => {
  const root = tempProject(t);
  put(
    root,
    'pyproject.toml',
    [
      '[project]',
      'dependencies = ["pika"]',
      '[project.optional-dependencies]',
      'cache = ["redis"]',
      '[dependency-groups]',
      'dev = ["pymongo"]',
      '[tool.poetry.dependencies]',
      'python = "^3.11"',
      'nats-py = "1"',
      '[tool.poetry.group.dev.dependencies]',
      'psycopg2 = "2"',
      '[tool.poetry.group.test.dependencies]',
      'motor = "1"',
      '[tool.poetry.group.main.dependencies]',
      'kafka-python = "2"',
    ].join('\n') + '\n',
  );
  for (const f of [
    'requirements-dev.txt',
    'requirements-test.txt',
    'requirements-dev-extra.txt',
    'dev-requirements.txt',
    'dev-requirements-ci.txt',
    'test-requirements.txt',
  ])
    put(root, f, 'redis\nelasticsearch\n');
  put(root, 'app.py', 'import pika, redis, pymongo, nats, psycopg2, motor, kafka, elasticsearch\n');
  const r = scanStack(root);
  assert.deepEqual(
    r.entries
      .map((e) => e.evidence.filter((x) => x.type === 'package').map((x) => x.note))
      .flat()
      .sort(),
    ['nats-py', 'pika'],
  );
  assert.deepEqual(r.unused, []);
  assert.deepEqual(r.unread, []);
});

test('a manifest in another folder is never evidence for an entry, and a dev gem is none at all', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"dependencies":{"ioredis":"5"}}');
  put(root, 'index.js', "require('ioredis');\n");
  put(root, 'docker-compose.yml', 'services:\n  cache:\n    image: redis:7\n');
  put(root, 'rb/Gemfile', 'group :test do\n  gem "redis"\nend\ngem "redis-extra"\n');
  put(root, 'other/Gemfile', 'gem "redis"\n');
  const r = scanStack(root);
  assert.equal(r.entries.length, 1);
  assert.ok(
    first(r.entries).evidence.every(
      (x) => !must(x.file).startsWith('rb/') && !must(x.file).startsWith('other/'),
    ),
    JSON.stringify(first(r.entries).evidence),
  );
  assert.deepEqual(
    r.unused.map((u) => [u.package, u.file]),
    [['redis', 'other/Gemfile']],
  );
});

test('a ] inside a quoted dependency does not close a pyproject list', () => {
  const py = readPyproject(
    '[project]\ndependencies = [\n  "redis[hiredis]>=5",\n  "pika",\n]\n[project.optional-dependencies]\nx = ["psycopg2"]\n',
  );
  assert.deepEqual(py.deps, [
    { pkg: 'redis', line: 3 },
    { pkg: 'pika', line: 4 },
  ]);
  assert.deepEqual(
    readPyproject('[project]\ndependencies = ["redis[hiredis]", "pika"]\n').deps.map((d) => d.pkg),
    ['redis', 'pika'],
  );
  assert.deepEqual(
    readPyproject('[project]\ndependencies = [\n  \'a[x]\',\n  "b"]\n[tool]\nz = 1\n').deps.map(
      (d) => d.pkg,
    ),
    ['a', 'b'],
  );
});

test('a gem with require: false is not loaded by Bundler.require', (t) => {
  const root = tempProject(t);
  put(
    root,
    'Gemfile',
    "gem 'redis', require: false\ngem 'bunny', :require => false\ngem 'nats-pure'\n",
  );
  put(root, 'config/application.rb', 'Bundler.require(*Rails.groups)\n');
  const r = scanStack(root);
  assert.deepEqual(names(r), ['queue: nats']);
  assert.deepEqual(r.unused.map((u) => u.package).sort(), ['bunny', 'redis']);
  put(root, 'lib/q.rb', "require 'redis'\n");
  assert.deepEqual(names(scanStack(root)).sort(), ['cache: redis', 'queue: nats']);
});

test('python imports: real import statements only, and a from-import names its module, not what it imports', (t) => {
  const root = tempProject(t);
  put(
    root,
    'requirements.txt',
    'redis\npika\npymongo\nnats-py\npsycopg2\nelasticsearch\nkafka-python\n',
  );
  put(
    root,
    'a.py',
    [
      'import os, sys as s, redis',
      'from messaging import (',
      '    helpers,',
      '    pika,',
      ')',
      'from . import pymongo',
      'from os import path; q = "nats"',
      'x = "import psycopg2"',
      "y = '''",
      'import elasticsearch',
      "'''",
      '# import kafka',
      'from app.cache import psycopg2',
      'print("a"); import kafka',
    ].join('\n') + '\n',
  );
  const r = scanStack(root);
  assert.deepEqual(names(r).sort(), ['cache: redis', 'queue: kafka']);
  assert.deepEqual(
    r.entries.map((e) => must(e.evidence.find((x) => x.type === 'import')).line).sort(),
    [1, 14],
  );
  assert.deepEqual(r.unused.map((u) => u.package).sort(), [
    'elasticsearch',
    'nats-py',
    'pika',
    'psycopg2',
    'pymongo',
  ]);
  assert.deepEqual(pythonImports(['from os import path; q = "pika"', 'import a.b as c, d']), [
    { line: 1, top: 'os' },
    { line: 2, top: 'a' },
    { line: 2, top: 'd' },
  ]);
});

test('ruby: a Rails app that calls Bundler.require uses every default-group gem, and test gems are not counted', (t) => {
  const root = tempProject(t);
  put(
    root,
    'Gemfile',
    "source 'https://rubygems.org'\ngem 'rails'\ngem 'redis'\ngroup :test do\n  gem 'bunny'\nend\n",
  );
  put(root, 'config/application.rb', "require_relative 'boot'\nBundler.require(*Rails.groups)\n");
  const r = scanStack(root);
  assert.deepEqual(
    r.entries.map((e) => [pair(e), e.evidence.map((x) => `${x.type} ${x.file}:${x.line}`)]),
    [['cache: redis', ['package Gemfile:3', 'import config/application.rb:2']]],
  );
  assert.deepEqual(r.unused, []);
  const plain = tempProject(t);
  put(plain, 'Gemfile', "gem 'redis'\n");
  put(plain, 'config/application.rb', 'class A; end\n');
  assert.deepEqual(
    scanStack(plain).unused.map((u) => u.package),
    ['redis'],
  );
});

test('a line inside a multi-line quoted env value is not a key', () => {
  assert.deepEqual(
    readEnv('A_URL=`first\nB_URL=inside\nend`\nC_URL=1\nD_URL=`one` # c\nE_URL=1\n').map(
      (k) => k.key,
    ),
    ['A_URL', 'C_URL', 'D_URL', 'E_URL'],
  );
  assert.deepEqual(
    readEnv(
      'A_URL="first\nB_URL=inside\nend"\nC_URL=1\nD_HOST=\'x\nE_HOST=y\'\nF_URL="done" # c\nG_URL=1\n',
    ).map((k) => k.key),
    ['A_URL', 'C_URL', 'D_HOST', 'F_URL', 'G_URL'],
  );
  assert.deepEqual(
    readEnv('A_URL="a \\" b\nB_URL=1\n c"\nZ_URL=2\n').map((k) => k.key),
    ['A_URL', 'Z_URL'],
  );
});

test('doctor: a damaged map, a deleted input and a project with another tool installed', (t) => {
  const root = gitProject(t);
  put(root, 'docker-compose.yml', 'services:\n  db:\n    image: redis:7\n');
  cli(root, 'stack');
  const file = join(root, '.phaseproof/stack.json');
  const saved = parsed(readFileSync(file, 'utf8'), isRecord);
  for (const inputs of [5, [5], ['../outside'], ['/etc/passwd'], 'x', [null]]) {
    writeFileSync(file, JSON.stringify({ ...saved, inputs }));
    const lines = cli(root, 'doctor')
      .out.split('\n')
      .filter((l) => /stack\.json/.test(l));
    assert.equal(lines.length, 1, JSON.stringify(inputs));
    assert.match(textValue(lines[0]), /is damaged/);
    assert.ok(!/older than/.test(first(lines)));
  }
  writeFileSync(file, '{ not json');
  assert.match(cli(root, 'doctor').out, /stack\.json is damaged/);
  writeFileSync(file, JSON.stringify(saved));
  assert.ok(!/stack\.json/.test(cli(root, 'doctor').out));
  rmSync(join(root, 'docker-compose.yml'));
  const gone = cli(root, 'doctor')
    .out.split('\n')
    .filter((l) => /stack\.json/.test(l));
  assert.equal(gone.length, 1);
  assert.match(
    textValue(gone[0]),
    /docker-compose\.yml was deleted since \.phaseproof\/stack\.json was made.*Run \/phaseproof:stack/,
  );
  assert.equal(cli(root, 'install', 'codex').code, 0);
  assert.match(
    cli(root, 'doctor').out,
    /docker-compose\.yml was deleted since .*Run phaseproof stack to refresh/,
  );
});

test('twenty thousand small files are read one at a time', (t) => {
  const root = tempProject(t);
  put(root, 'requirements.txt', 'redis\n');
  for (const i of range(20000))
    put(root, `pkg/m${String(i).padStart(5, '0')}.py`, `value_${i} = ${i}\n`);
  put(root, 'pkg/zz_last.py', 'import redis\n');
  const { stack: r, filesRead, peakHeld } = scanStats(root);
  assert.equal(filesRead, 20001);
  assert.equal(peakHeld, 1);
  assert.deepEqual(names(r), ['cache: redis']);
  assert.ok(JSON.stringify(r).length < 5000);
});

test('a link is skipped and named once', (t) => {
  const root = tempProject(t);
  put(root, 'real/package.json', '{"dependencies":{"mongodb":"6"}}');
  put(root, 'real/a.js', "require('mongodb');\n");
  try {
    symlinkSync(join(root, 'real'), join(root, 'alias'), 'dir');
    symlinkSync(join(root, 'real/a.js'), join(root, 'link.js'));
  } catch (e) {
    t.skip(`links cannot be made here (${field(e, 'code')})`);
    return;
  }
  const r = scanStack(root);
  assert.deepEqual(r.links, ['alias', 'link.js']);
  assert.equal(names(r).length, 1);
  assert.equal(
    formatStack(r)
      .split('\n')
      .filter((l) => l.startsWith('skipped a link')).length,
    2,
  );
});

test('the skill never has an env file opened, by the explorer or by the main agent', () => {
  const skill = read('skills/stack/SKILL.md');
  assert.match(skill, /Never open[^.]*env file[^.]*`\.env`[^.]*`\.env\.\*`[^.]*`\*\.env`/i);
  assert.match(skill, /by key name/);
  for (const line of skill.split('\n').filter((l) => /^\d\./.test(l)))
    assert.ok(!/open (?:the )?env/i.test(line), line);
  assert.doesNotMatch(skill, /including env/i);
  const step5 = skill.split('\n').find((l) => /^5\./.test(l));
  assert.match(textValue(step5), /source files only/);
  assert.match(textValue(step5), /env/i);
});

test('any requirements file with a dev word in its name is not runtime', (t) => {
  const root = tempProject(t);
  const files = [
    'requirements_dev.txt',
    'requirements_test.txt',
    'requirements.dev.txt',
    'requirements-tests.txt',
    'requirements-testing.txt',
    'requirements-lint.txt',
    'requirements-docs.txt',
    'requirements-ci.txt',
    'requirements-local.txt',
    'Requirements-Dev.txt',
    'dev_requirements.txt',
    'ci-requirements.txt',
    'requirements/dev.txt',
  ];
  for (const f of files) put(root, f, 'redis\nelasticsearch\n');
  put(root, 'app.py', 'import redis, elasticsearch\n');
  const r = scanStack(root);
  assert.deepEqual([r.entries, r.unused, r.unread], [[], [], []]);
  put(root, 'requirements-prod.txt', 'redis\n');
  put(root, 'requirements_base.txt', 'elasticsearch\n');
  const r2 = scanStack(root);
  assert.deepEqual(names(r2).sort(), ['cache: redis', 'database: elasticsearch']);
});

test('a gem is runtime only when it is plainly in the default group', () => {
  const gems = (text: string) => readGemfile(text).deps.map((d) => [d.pkg, d.dev]);
  assert.deepEqual(
    gems(
      "gem 'a'\ngem 'b', group: :test\ngem 'c', :group => :test\ngem 'd', group: \"test\"\ngem 'e', groups: %i[test development]\ngem 'f', :groups => [:test]\ngem 'g', group: [:default, :test]\ngem('h', group: :test)\n",
    ),
    [
      ['a', false],
      ['b', true],
      ['c', true],
      ['d', true],
      ['e', true],
      ['f', true],
      ['g', false],
      ['h', true],
    ],
  );
  assert.deepEqual(
    gems(
      "group(:test) do\n  gem 'a'\nend\ngroup :x, optional: true do\n  gem 'b'\nend\ngroup :default, :test do\n  gem 'c'\nend\ngroup :ci do\n  gem 'd'\n  group :default do\n    gem 'e'\n  end\n  gem 'f'\nend\ngem 'g'\n",
    ),
    [
      ['a', true],
      ['b', true],
      ['c', false],
      ['d', true],
      ['e', true],
      ['f', true],
      ['g', false],
    ],
  );
});

test("evidence stays in the entry's own folder: a root env file and another service's source are not evidence for services/b", (t) => {
  const root = tempProject(t);
  for (const s of ['a', 'b']) {
    put(root, `services/${s}/package.json`, `{"name":"${s}","dependencies":{"ioredis":"5"}}`);
    put(root, `services/${s}/index.js`, "require('ioredis');\n");
  }
  put(root, 'services/a/src/x.js', 'new Redis(process.env.REDIS_URL);\n');
  put(root, '.env', 'REDIS_URL=x\n');
  put(root, 'docker-compose.yml', 'services:\n  cache:\n    image: redis:7\n');
  const r = scanStack(root);
  assert.deepEqual(
    r.entries.map((e) => [e.folder, e.evidence.map((x) => x.file).sort()]),
    [
      ['services/a', ['docker-compose.yml', 'services/a/index.js', 'services/a/package.json']],
      ['services/b', ['docker-compose.yml', 'services/b/index.js', 'services/b/package.json']],
    ],
  );
  assert.deepEqual(
    r.candidates.map((c) => [c.name, c.use?.file]),
    [['redis', 'services/a/src/x.js']],
  );
  put(root, 'services/b/.env', 'REDIS_URL=x\n');
  put(root, 'services/b/src/y.js', 'const u = process.env.REDIS_URL;\n');
  const r2 = scanStack(root);
  assert.deepEqual(
    must(r2.entries[1])
      .evidence.map((x) => must(x.file))
      .filter((f) => /env|y\.js/.test(f)),
    ['services/b/.env', 'services/b/src/y.js'],
  );
  assert.ok(first(r2.entries).evidence.every((x) => !/env|y\.js/.test(must(x.file))));
  put(root, 'services/b/api.yaml', 'openapi: 3.0.0\ninfo:\n  title: Redis API\npaths: {}\n');
  put(root, 'api.yaml', 'openapi: 3.0.0\ninfo:\n  title: Redis API\npaths: {}\n');
  const r3 = scanStack(root);
  assert.ok(first(r3.entries).evidence.every((x) => x.type !== 'spec'));
  assert.equal(must(r3.entries[1]).evidence.filter((x) => x.type === 'spec').length, 1);
});

test('a source file over 1 MB is named, and what only it could import is "not checked", not "unused"', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"dependencies":{"mongodb":"6","kafkajs":"2"}}');
  put(root, 'small.js', "require('kafkajs');\n");
  put(root, 'big.js', `require('mongodb');\n// ${'x'.repeat(1024 * 1024)}\n`);
  put(root, 'other/requirements.txt', 'redis\n');
  put(root, 'other/a.py', 'x = 1\n');
  const r = scanStack(root);
  assert.deepEqual(r.unread, [
    { file: 'big.js', reason: 'it is larger than 1 MB, so it was not checked for imports' },
  ]);
  assert.deepEqual(
    r.notChecked.map((u) => u.package),
    ['mongodb'],
  );
  assert.deepEqual(
    r.unused.map((u) => u.package),
    ['redis'],
  );
  assert.deepEqual(names(r), ['queue: kafka']);
  assert.match(formatStack(r), /not checked \(.*\)\n {2}mongodb /);
  assert.match(
    formatStack(r),
    /could not read big\.js: it is larger than 1 MB, so it was not checked for imports/,
  );
});

test('a folder that cannot be opened is named', (t) => {
  if (process.platform === 'win32' || process.getuid?.() === 0)
    return t.skip('permissions cannot be taken away here');
  const root = tempProject(t);
  put(root, 'secret/a.txt', 'x');
  chmodSync(join(root, 'secret'), 0o000);
  try {
    assert.deepEqual(scanStack(root).unread, [
      { file: 'secret', reason: 'the folder could not be opened' },
    ]);
  } finally {
    chmodSync(join(root, 'secret'), 0o755);
  }
});

test('a Gradle block comment, an optional poetry dependency and a poetry dependency table are handled', () => {
  assert.deepEqual(
    readGradle(
      'dependencies {\n  /*\n  implementation "a:b:1"\n  */\n  implementation "c:d:1"\n}\n',
    ).deps,
    [{ pkg: 'c:d', line: 5 }],
  );
  assert.deepEqual(
    readGradle(
      '/* dependencies {\n implementation "a:b:1"\n} */\ndependencies {\n implementation "e:f:1"\n}\n',
    ).deps,
    [{ pkg: 'e:f', line: 5 }],
  );
  const problems: string[] = [];
  const py = readPyproject(
    '[tool.poetry.dependencies]\nredis = { version = "5", optional = true }\npika = "1"\n[tool.poetry.dependencies.psycopg2]\nversion = "2"\n[project]\ndependencies = ["a ; extra == \\"x\\"", "b"]\n',
    problems,
  );
  assert.deepEqual(
    py.deps.map((d) => d.pkg),
    ['pika', 'b'],
  );
  assert.deepEqual(problems, [
    'line 4: a dependency written as its own table, which this reader does not read',
  ]);
  assert.deepEqual(
    readRequirements('a\nb ; extra == "x"\n').deps.map((d) => d.pkg),
    ['a'],
  );
});

test('a compose services list, a dependencies array and an unterminated pom.xml are "could not read"', (t) => {
  assert.throws(() => readCompose('services:\n  - a\n  - b\n'), /^.*line 1: services is not a map/);
  assert.throws(() => readNpm('{"dependencies":["a"]}'), /dependencies is not an object/);
  assert.throws(() => readComposer('{"require":"x"}'), /require is not an object/);
  assert.throws(
    () =>
      readPom(
        '<project><dependencies><dependency><groupId>a</groupId><artifactId>b</artifactId></dependencies>',
      ),
    Unreadable,
  );
  assert.throws(
    () => readPom('<project><!-- never closed <dependencies></dependencies></project>'),
    Unreadable,
  );
  const root = tempProject(t);
  put(root, 'docker-compose.yml', 'services:\n  - a\n');
  put(root, 'package.json', '{"dependencies":[]}');
  put(root, 'pom.xml', '<project><dependency>');
  assert.deepEqual(
    scanStack(root)
      .unread.map((u) => u.file)
      .sort(),
    ['docker-compose.yml', 'package.json', 'pom.xml'],
  );
});

test("rule B has one choke point: the reviewer's stripe project, and no other caller of related() touches evidence", (t) => {
  const root = tempProject(t);
  put(root, '.env', 'STRIPE_API_KEY=x\n');
  put(
    root,
    'openapi/stripe.yaml',
    'openapi: 3.0.0\ninfo:\n  title: Stripe API\npaths:\n  /v1/charges:\n    post:\n      x: 1\n',
  );
  put(root, 'billing/package.json', '{"name":"billing","dependencies":{"stripe":"14"}}');
  put(root, 'billing/index.js', "const Stripe = require('stripe');\n");
  put(root, 'web/package.json', '{"name":"web"}');
  put(root, 'web/pay.js', 'const key = process.env.STRIPE_API_KEY;\n');
  const r = scanStack(root);
  assert.deepEqual(
    r.entries.map((e) => [pair(e), e.folder, e.evidence.map((x) => x.file)]),
    [['outside API: stripe', 'billing', ['billing/package.json', 'billing/index.js']]],
  );
  assert.deepEqual(
    r.candidates.map((c) => [c.name, c.file, must(c.use).file]),
    [['stripe', '.env', 'web/pay.js']],
  );
  assert.deepEqual(
    r.specs.map((s) => s.file),
    ['openapi/stripe.yaml'],
  );
  assert.equal(r.entries[0]?.contract?.source, 'sdk');
  // `related` is called `isRelated` now. The registry's `find` is its one caller.
  const callers = SOURCE_DIRS.filter((dir) => /^src\/stack(\/|$)/.test(dir)).flatMap((dir) =>
    readdirSync(join(ROOT, dir))
      .filter((f) => f.endsWith('.ts'))
      .flatMap((f) =>
        read(`${dir}/${f}`)
          .split('\n')
          .filter((l) => /\bisRelated\b/.test(l) && !/^(?:import|export const isRelated)/.test(l))
          .map((l) => `${f}: ${l.trim()}`),
      ),
  );
  assert.deepEqual(callers, [
    'registry.ts: (byName.get(name) ?? []).filter((slot) => isRelated(slot.folder, folder)),',
  ]);
});

test('only the runtime sections count', (t) => {
  assert.deepEqual(
    readNpm(
      '{"dependencies":{"a":"1"},"optionalDependencies":{"b":"1"},"peerDependencies":{"c":"1"},"devDependencies":{"d":"1"},"bundleDependencies":["e"]}',
    ).deps.map((d) => d.pkg),
    ['a'],
  );
  assert.deepEqual(
    readComposer(
      '{"require":{"php":">=8","ext-json":"*","a/b":"1"},"require-dev":{"c/d":"1"}}',
    ).deps.map((d) => d.pkg),
    ['a/b'],
  );
  const pom =
    '<project>\n<parent><groupId>p</groupId><artifactId>pp</artifactId></parent>\n<dependencyManagement><dependencies><dependency><groupId>m</groupId><artifactId>managed</artifactId></dependency></dependencies></dependencyManagement>\n<dependencies>\n<dependency><groupId>a</groupId><artifactId>compile</artifactId></dependency>\n<dependency><groupId>a</groupId><artifactId>explicit</artifactId><scope>compile</scope></dependency>\n<dependency><groupId>a</groupId><artifactId>run</artifactId><scope>runtime</scope></dependency>\n<dependency><groupId>a</groupId><artifactId>prov</artifactId><scope>provided</scope></dependency>\n<dependency><groupId>a</groupId><artifactId>sys</artifactId><scope>system</scope></dependency>\n<dependency><groupId>a</groupId><artifactId>opt</artifactId><optional>true</optional></dependency>\n</dependencies>\n<profiles><profile><dependencies><dependency><groupId>q</groupId><artifactId>profiled</artifactId></dependency></dependencies></profile></profiles>\n</project>\n';
  assert.deepEqual(
    readPom(pom).deps.map((d) => d.pkg),
    ['a:compile', 'a:explicit', 'a:run'],
  );
  const gradle =
    'dependencies {\n  implementation "a:1:1"\n  api "b:2:1"\n  runtimeOnly "c:3:1"\n  compile "d:4:1"\n  runtime "e:5:1"\n  compileOnly "f:6:1"\n  annotationProcessor "g:7:1"\n  kapt "h:8:1"\n  ksp "i:9:1"\n  testImplementation "j:10:1"\n  debugImplementation "k:11:1"\n}\n';
  assert.deepEqual(
    readGradle(gradle).deps.map((d) => d.pkg),
    ['a:1', 'b:2', 'c:3', 'd:4', 'e:5'],
  );
  assert.deepEqual(
    readGoMod(
      'require (\n a.io/x v1.0.0\n b.io/y v1.0.0 // indirect\n)\nreplace c.io/z => ./z\n',
    ).deps.map((d) => d.pkg),
    ['a.io/x'],
  );
  const root = tempProject(t);
  put(
    root,
    'package.json',
    '{"optionalDependencies":{"ioredis":"5"},"peerDependencies":{"pg":"8"}}',
  );
  put(root, 'a.js', "require('ioredis'); require('pg');\n");
  const r = scanStack(root);
  assert.deepEqual([r.entries, r.unused, r.unread], [[], [], []]);
});

test('a line this reader cannot parse inside an allowed section gives a note', () => {
  const cases: [(problems: string[]) => unknown, number][] = [
    [(p) => readPyproject('[project]\ndependencies = [\n  "ok",\n  "@@bad",\n]\n', p), 4],
    [(p) => readPyproject('[tool.poetry.dependencies]\nok = "1"\n???\n', p), 3],
    [(p) => readGoMod('require (\n a.io/x v1\n garbage\n)\n', p), 3],
    [
      (p) =>
        readPom(
          '<project><dependencies>\n<dependency><artifactId>x</artifactId></dependency>\n</dependencies></project>',
          p,
        ),
      2,
    ],
  ];
  for (const [run, line] of cases) {
    const problems: string[] = [];
    run(problems);
    assert.equal(problems.length, 1);
    assert.match(first(problems), new RegExp(`^line ${line}: [a-z ]+$`));
  }
});

test('requirements follow -r includes the way a Django project lays them out', (t) => {
  const root = tempProject(t);
  put(root, 'requirements.txt', '-r requirements/production.txt\n');
  put(root, 'requirements/production.txt', '-r base.txt\n-c constraints.txt\npika\n');
  put(root, 'requirements/base.txt', 'redis\n# note\npsycopg2\n');
  put(root, 'requirements/dev.txt', '-r base.txt\nelasticsearch\n');
  put(root, 'requirements/constraints.txt', 'nats-py\n');
  put(root, 'app.py', 'import redis, pika, nats, elasticsearch\n');
  const r = scanStack(root);
  assert.deepEqual(names(r).sort(), ['cache: redis', 'queue: rabbitmq']);
  assert.deepEqual(
    r.entries
      .map((e) => must(e.evidence.find((x) => x.type === 'package')))
      .map((x) => `${x.file}:${x.line}`)
      .sort(),
    ['requirements/base.txt:1', 'requirements/production.txt:3'],
  );
  assert.deepEqual(
    r.unused.map((u) => `${u.package} ${u.file}:${u.line}`),
    ['psycopg2 requirements/base.txt:3'],
  );
  assert.ok(r.inputs.includes('requirements/base.txt'));
  assert.ok(
    !r.inputs.includes('requirements/dev.txt') &&
      !r.inputs.includes('requirements/constraints.txt'),
  );
});

test('an include is read once, stays inside the project, follows no link and goes at most five deep', (t) => {
  const root = tempProject(t);
  put(root, 'requirements-base.txt', 'redis\n');
  put(
    root,
    'requirements.txt',
    '-r requirements-base.txt\n-r ../outside.txt\n-r /etc/hosts.txt\n-r missing.txt\n-r a1.txt\n',
  );
  for (const i of range(7, 1)) put(root, `a${i}.txt`, `-r a${i + 1}.txt\n`);
  put(root, 'a7.txt', 'pika\n');
  put(root, 'app.py', 'import redis, pika\n');
  const r = scanStack(root);
  const notes = r.unread.map((u) => `${u.file} ${reasonIn(u)}`).sort();
  assert.deepEqual(notes, [
    'a5.txt line 1: includes nested more than 5 deep',
    'requirements.txt line 2: an included file outside the project',
    'requirements.txt line 3: an included file outside the project',
    'requirements.txt line 4: an included file that is missing, is a link, or is too large',
  ]);
  assert.deepEqual(
    r.entries.map((e) => e.evidence.filter((x) => x.type === 'package').length),
    [1],
  );
  assert.deepEqual(
    r.inputs.filter((f) => f === 'requirements-base.txt'),
    ['requirements-base.txt'],
  );
  try {
    symlinkSync(join(root, 'a7.txt'), join(root, 'linked.txt'));
  } catch (error) {
    t.diagnostic(`links cannot be made here: ${error}`);
    return;
  }
  put(root, 'requirements.txt', '-r linked.txt\n');
  assert.match(
    scanStack(root).unread.map(reasonIn).join('\n'),
    /line 1: an included file that is missing, is a link/,
  );
});

test('a Gradle version catalog reference is a note, not a silent loss', () => {
  const problems: string[] = [];
  const got = readGradle(
    'dependencies {\n  implementation libs.redis\n  api(libs.bundles.kafka)\n  implementation "a:b:1"\n  implementation group: "x", name: "y"\n}\n',
    problems,
  );
  assert.deepEqual(got.deps, [{ pkg: 'a:b', line: 4 }]);
  assert.deepEqual(problems, [
    'line 2: version catalog not read',
    'line 3: version catalog not read',
  ]);
});

test('setup.py and setup.cfg are named, a compose image default is read, and skipped folders are named', (t) => {
  const root = tempProject(t);
  put(root, 'setup.py', 'from setuptools import setup\n');
  put(root, 'a/setup.cfg', '[metadata]\n');
  put(
    root,
    'docker-compose.yml',
    'services:\n  db:\n    image: ${DB_IMAGE:-postgres:16}\n  c:\n    image: ${CACHE:-redis}\n  d:\n    image: ${MONGO-mongo:7}\n  e:\n    image: ${NOPE}\n',
  );
  put(root, 'node_modules/x/package.json', '{}');
  put(root, 'dist/x.js', '');
  put(root, 'sub/vendor/y.js', '');
  const r = scanStack(root);
  assert.deepEqual(r.unrecognised, ['a/setup.cfg', 'setup.py']);
  assert.deepEqual(names(r).sort(), ['cache: redis', 'database: mongodb', 'database: postgres']);
  assert.deepEqual(r.skipped, ['dist', 'node_modules', 'vendor']);
  assert.match(formatStack(r), /folders skipped by name: dist, node_modules, vendor/);
});

test('Gradle: only a top-level dependencies block (or one in allprojects or subprojects) is runtime', () => {
  const text = [
    'buildscript { dependencies { classpath "a:b:1" } }',
    'testing {',
    '  suites {',
    '    test {',
    '      dependencies {',
    '        implementation "c:d:1"',
    '      }',
    '    }',
    '  }',
    '}',
    'sourceSets { main { dependencies { implementation "m:n:1" } } }',
    'dependencies {',
    '  "implementation"("e:f:1")',
    "  'api'('o:p:1')",
    '  constraints {',
    '    implementation "g:h:1"',
    '  }',
    '  api "i:j:1"',
    '}',
    'subprojects {',
    '  dependencies {',
    '    implementation "k:l:1"',
    '  }',
    '}',
    'allprojects { dependencies { implementation "q:r:1" } }',
    'project(":x") {',
    '  dependencies { implementation "s:t:1" }',
    '}',
  ].join('\n');
  assert.deepEqual(
    readGradle(text).deps.map((d) => `${d.pkg}@${d.line}`),
    ['e:f@13', 'o:p@14', 'i:j@18', 'k:l@22', 'q:r@25'],
  );
});

test('pip includes belong to the root file that walks them, so folders can share one and each keeps its own entries', (t) => {
  const root = tempProject(t);
  put(root, 'common/base.txt', 'redis\n');
  put(root, 'api/requirements.txt', '-r ../common/base.txt\n');
  put(root, 'worker/requirements.txt', '-r ../common/base.txt\n');
  put(root, 'worker/w.py', 'import redis\n');
  const r = scanStack(root);
  assert.deepEqual(
    r.entries.map((e) => [
      pair(e),
      e.folder,
      e.evidence.map((x) => `${x.type} ${x.file}:${x.line}`),
    ]),
    [['cache: redis', 'worker', ['package common/base.txt:1', 'import worker/w.py:1']]],
  );
  assert.deepEqual(r.unused, []);
  assert.deepEqual(
    r.inputs.filter((f) => f === 'common/base.txt'),
    ['common/base.txt'],
  );
  const other = tempProject(t);
  put(other, 'requirements.txt', 'redis\n');
  put(other, 'api/requirements.txt', '-r ../requirements.txt\n');
  put(other, 'worker.py', 'import redis\n');
  const r2 = scanStack(other);
  assert.deepEqual(
    r2.entries.map((e) => [
      pair(e),
      e.folder,
      e.evidence.map((x) => `${x.type} ${x.file}:${x.line}`),
    ]),
    [['cache: redis', '.', ['package requirements.txt:1', 'import worker.py:1']]],
  );
  assert.deepEqual(r2.unused, []);
});

test('requirements with a URL: a #egg= or name @ gives the name only, anything else is a note, and no URL text is printed', (t) => {
  const root = tempProject(t);
  put(
    root,
    'requirements.txt',
    [
      'git+https://TOKEN_AAA@github.com/a/b.git#egg=redis',
      '-e git+https://TOKEN_BBB@x.io/y.git#egg=pika&subdirectory=z',
      'https://user:TOKEN_CCC@h.io/x.whl',
      '-e .',
      'nats-py @ https://TOKEN_DDD@h.io/n.whl',
      '--index-url https://u:TOKEN_EEE@h.io/simple',
      'elasticsearch>=8',
    ].join('\n') + '\n',
  );
  put(root, 'a.py', 'import redis, pika, nats, elasticsearch\n');
  const r = cli(root, 'stack');
  assert.equal(r.code, 0);
  const json = readFileSync(join(root, '.phaseproof/stack.json'), 'utf8');
  assert.ok(!/TOKEN_/.test(`${r.out}${json}`));
  assert.deepEqual(
    parsed(json, isStackFile)
      .entries.map((e) => e.name)
      .sort(),
    ['elasticsearch', 'nats', 'rabbitmq', 'redis'],
  );
  assert.match(r.out, /could not read requirements\.txt: line 3: a URL or path requirement/);
  assert.match(r.out, /could not read requirements\.txt: line 4: a URL or path requirement/);
});

test('a Python string continued with a backslash, or a triple-quoted one, hides what is inside', () => {
  assert.deepEqual(
    pythonImports(['x = "abc \\', 'import redis"', 'import pika']).map((i) => i.top),
    ['pika'],
  );
  assert.deepEqual(
    pythonImports(["x = 'a\\", 'b\\', "import redis'", 'import nats']).map((i) => i.top),
    ['nats'],
  );
  assert.deepEqual(
    pythonImports([
      'x = """',
      'import redis',
      '"""; import pika',
      "y = '''a",
      'import kafka',
      "''' + 'b'",
      'import nats',
    ]).map((i) => i.top),
    ['pika', 'nats'],
  );
  assert.deepEqual(
    pythonImports(['x = "unterminated', 'import redis']).map((i) => i.top),
    ['redis'],
  );
});

test('twenty thousand env keys against four hundred thousand source lines, and a big compose file, stay fast', (t) => {
  const root = tempProject(t);
  const keys = [];
  for (const i of range(20000)) keys.push(`SVC${i}_URL=x`);
  put(root, '.env', `${keys.join('\n')}\n`);
  for (const f of range(40)) {
    const lines = [];
    for (const i of range(10000)) lines.push(`const v${i} = compute(${i}, 'text');`);
    if (f === 39) lines.push('const u = process.env.SVC19999_URL;');
    put(root, `src/f${String(f).padStart(2, '0')}.js`, lines.join('\n') + '\n');
  }
  const services = ['services:'];
  for (const i of range(20000)) services.push(`  s${i}:`, `    image: redis:7`);
  put(root, 'docker-compose.yml', `${services.join('\n')}\n`);
  const started = Date.now();
  const r = scanStack(root);
  assert.ok(Date.now() - started < 20000, `${Date.now() - started} ms`);
  assert.equal(r.candidates.length, 20000);
  assert.deepEqual(r.candidates.at(-1)?.use, { file: 'src/f39.js', line: 10001 });
  assert.equal(r.entries.length, 1);
});

test('a PEP 508 name followed by a space and a version in parentheses is still the name, and a pom leaf skips comments and reads CDATA', () => {
  assert.deepEqual(
    readRequirements('redis (>=4)\npika ( >= 1 )\nnats-py\n', []).deps.map((d) => d.pkg),
    ['redis', 'pika', 'nats-py'],
  );
  assert.deepEqual(
    readPom(
      '<project><dependencies><dependency><groupId>g</groupId><artifactId><!-- c -->jedis</artifactId></dependency><dependency><groupId><![CDATA[h]]></groupId><artifactId>a<!-- x -->b<!-- y --></artifactId></dependency></dependencies></project>',
    ).deps.map((d) => d.pkg),
    ['g:jedis', 'h:ab'],
  );
});

test('python imports are read in one pass: an opened from-import swallows its lines once, and a repeated name counts once', () => {
  const lines = [
    'from a import (',
    'b,',
    'import hidden',
    ')',
    'import c, d, c',
    'x = 1; import e',
  ];
  assert.deepEqual(pythonImports(lines), [
    { line: 1, top: 'a' },
    { line: 5, top: 'c' },
    { line: 5, top: 'd' },
    { line: 6, top: 'e' },
  ]);
  assert.deepEqual(
    pythonImports(['from a import (', ...Array<string>(300).fill('import z'), 'import y']).map(
      (i) => i.top,
    ),
    ['a', 'z', 'y'],
  );
});

test('python imports: code after the closing parenthesis is read, and the line where the 200-line limit stops is read', () => {
  assert.deepEqual(pythonImports(['from x import (', '    a); import redis']), [
    { line: 1, top: 'x' },
    { line: 2, top: 'redis' },
  ]);
  assert.deepEqual(
    pythonImports(['from x import (', ...Array<string>(199).fill('a,'), 'import redis']).map(
      (i) => i.top,
    ),
    ['x', 'redis'],
  );
  assert.deepEqual(
    pythonImports(['from x import (', ...Array<string>(199).fill('a,'), 'import redis; f()']).map(
      (i) => i.top,
    ),
    ['x', 'redis'],
  );
  assert.deepEqual(
    pythonImports([
      'from x import (',
      ...Array<string>(199).fill('a,'),
      'from redis import (Redis)',
    ]).map((i) => i.top),
    ['x', 'redis'],
  );
  assert.deepEqual(
    pythonImports(['from x import (', ...Array<string>(198).fill('a,'), 'b) ; import pika']).map(
      (i) => i.top,
    ),
    ['x', 'pika'],
  );
});

test('Gradle: a one-line dependencies block and a brace on the next line both count', () => {
  assert.deepEqual(readGradle("dependencies { implementation 'redis.clients:jedis:5' }\n").deps, [
    { pkg: 'redis.clients:jedis', line: 1 },
  ]);
  assert.deepEqual(
    readGradle(
      "dependencies\n{\n  implementation 'a:b:1'\n  api 'c:d:1'; runtimeOnly 'e:f:1'\n}\nbuildscript\n{\n  dependencies { implementation 'x:y:1' }\n}\n",
    ).deps.map((d) => `${d.pkg}@${d.line}`),
    ['a:b@3', 'c:d@4', 'e:f@4'],
  );
  assert.deepEqual(
    readGradle(
      "dependencies {\n  implementation 'a:b:1' // 'c:d:1'\n  implementation /* x */ 'e:f:1'\n  /* implementation 'g:h:1' */\n}\n",
    ).deps.map((d) => d.pkg),
    ['a:b'],
  );
});

test('an include that points at an env file is a note and is never opened', (t) => {
  const root = tempProject(t);
  put(
    root,
    'requirements.txt',
    '-r .env\n-c prod.env\n-r .env.production\n-c constraints.txt\nredis\n',
  );
  put(root, '.env', 'SECRET_TOKEN_ZZZ=1\nREDIS_URL=x\n');
  put(root, 'prod.env', 'pika\n');
  put(root, '.env.production', 'nats-py\n');
  put(root, 'constraints.txt', 'elasticsearch\n');
  put(root, 'a.py', 'import redis, pika, nats, elasticsearch\n');
  const r = scanStack(root);
  assert.deepEqual(names(r), ['cache: redis']);
  assert.deepEqual(r.unread.map(reasonIn), [
    'line 1: include points at an env file, not read',
    'line 2: include points at an env file, not read',
    'line 3: include points at an env file, not read',
  ]);
  assert.ok(!r.inputs.some((f) => /env/.test(f)));
});

test('hostile 1 MB inputs finish the whole run in seconds: a million braces, and a quarter of a million bad lines', (t) => {
  const root = tempProject(t);
  put(root, 'braces/build.gradle', `dependencies {\n${`${'){'.repeat(1900)}\n`.repeat(260)}`);
  put(root, 'lines/requirements.txt', './x\n'.repeat(249_000));
  const started = Date.now();
  const r = cli(root, 'stack');
  assert.equal(r.code, 0);
  assert.ok(Date.now() - started < 5000, `${Date.now() - started} ms`);
  const notes = r.out.split('\n').filter((l) => /lines\/requirements\.txt/.test(l));
  assert.equal(notes.length, 21);
  assert.equal(
    notes.at(-1),
    'and 248999 more problems in lines/requirements.txt'.replace('248999', String(248_999 - 19)),
  );
  assert.equal(notes.filter((l) => l.startsWith('could not read')).length, 20);
  const map = readFileSync(join(root, '.phaseproof/stack.json'), 'utf8');
  assert.ok(parsed(map, isStackFile).unread.length <= 22);
});

const LIMIT = 1_000_000;
const fill = (head: string, one: (i: number) => string, tail = '', join = '') => {
  // No piece is shorter than one byte, so this many pieces always reach the limit.
  const parts: string[] = [];
  const sizes = [head.length + tail.length];
  for (const i of range(LIMIT)) {
    if (last(sizes) >= LIMIT - 200) break;
    const piece = one(i);
    sizes.push(last(sizes) + piece.length + join.length);
    parts.push(piece);
  }
  return `${head}${parts.join(join)}${tail}`;
};

const HOSTILE = {
  'package.json': () => ({
    'package.json': fill('{"dependencies":{', (i) => `"p${i}":"1"`, '}}', ','),
  }),
  'requirements with -r include': () => ({
    'requirements.txt': '-r base.txt\n',
    'base.txt': fill('', (i) => `p${i}\n`),
  }),
  'requirements with an include flood': () => ({
    'requirements.txt': fill('', (i) => `-r f${i}.txt\n`),
  }),
  'requirements with one package repeated': () => ({
    'requirements.txt': 'redis\n'.repeat(160_000),
    'a.py': 'import redis\n',
  }),
  pyproject: () => ({
    'pyproject.toml': fill('[project]\ndependencies = [\n', (i) => `  "p${i}",\n`, ']\n'),
  }),
  'go.mod': () => ({
    'go.mod': fill('module m\nrequire (\n', (i) => `\tx.io/p${i} v1.0.0\n`, ')\n'),
  }),
  pom: () => ({
    'pom.xml': fill(
      '<project><dependencies>\n',
      (i) => `<dependency><groupId>g</groupId><artifactId>p${i}</artifactId></dependency>\n`,
      '</dependencies></project>\n',
    ),
  }),
  gradle: () => ({
    'build.gradle': fill('dependencies {\n', (i) => `  implementation "g:p${i}:1"\n`, '}\n'),
  }),
  composer: () => ({ 'composer.json': fill('{"require":{', (i) => `"v/p${i}":"1"`, '}}', ',') }),
  gemfile: () => ({ Gemfile: fill('', (i) => `gem 'p${i}'\n`) }),
  'gemfile with groups never closed': () => ({
    Gemfile: `${'group :x do\n'.repeat(40_000)}${"gem 'redis'\n".repeat(40_000)}`,
  }),
  'env, one key repeated': () => ({ '.env': 'REDIS_URL=x\n'.repeat(80_000) }),
  'env, distinct keys': () => ({ '.env': fill('', (i) => `K${i}_URL=x\n`) }),
  compose: () => ({
    'docker-compose.yml': fill('services:\n', (i) => `  s${i}:\n    image: redis:7\n`),
  }),
  'compose, built services': () => ({
    'docker-compose.yml': fill('services:\n', (i) => `  s${i}:\n    build: ./s${i}\n`),
  }),
  kubernetes: () => ({
    'k8s/a.yaml': fill(
      '',
      (i) =>
        `apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: d${i}\nspec:\n  template:\n    spec:\n      containers:\n        - image: redis:7\n---\n`,
    ),
  }),
  helm: () => ({ 'values.yaml': fill('', (i) => `p${i}:\n  image: redis:7\n`) }),
  openapi: () => ({
    'api.yaml': fill(
      'openapi: 3.0.0\ninfo:\n  title: T\npaths:\n',
      (i) => `  /p${i}:\n    get:\n      x: 1\n`,
    ),
  }),
  'asyncapi with a broker': () => ({
    'docker-compose.yml': 'services:\n  q:\n    image: rabbitmq:3\n',
    'events.yaml': fill(
      'asyncapi: 2.6.0\ninfo:\n  title: E\nservers:\n  s:\n    protocol: amqp\nchannels:\n',
      (i) => `  c${i}:\n    publish: {}\n`,
    ),
  }),
  'python source': () => ({
    'requirements.txt': 'redis\n',
    '.env': 'NEVER_URL=x\n',
    'a.py': fill('', (i) => `import m${i}\n`),
  }),
  'python from-imports opened and never closed, mostly semicolons': () => ({
    'requirements.txt': 'redis\n',
    'a.py': `${`from a import (${';'.repeat(3980)}\n`.repeat(250)}`,
  }),
  'python from-imports opened and never closed, many short lines': () => ({
    'requirements.txt': 'redis\n',
    'a.py': `${`from a import (${';'.repeat(85)}\n`.repeat(10000)}`,
  }),
  'python import lists of repeated names': () => ({
    'requirements.txt': 'redis\n',
    'a.py': `${`from a import (;import b${',b'.repeat(1985)}\n`.repeat(250)}`,
  }),
  'javascript source': () => ({
    'package.json': '{"dependencies":{"ioredis":"5"}}',
    '.env': 'NEVER_URL=x\n',
    'a.js': fill('', (i) => `const x${i} = require('m${i}');\n`),
  }),
};

test('every reader, handed a file near 1 MB with as many entries as fit, finishes the run in seconds', (t) => {
  const times: [string, number][] = [['', 0]];
  for (const [name, make] of Object.entries(HOSTILE)) {
    const root = tempProject(t);
    for (const [file, text] of Object.entries(make())) {
      assert.ok(text.length <= 1024 * 1024, `${name}: ${file} is ${text.length} bytes`);
      put(root, file, text);
    }
    const started = Date.now();
    const r = cli(root, 'stack');
    const took = Date.now() - started;
    times.push([name, took]);
    assert.equal(r.code, 0, `${name}: ${r.err}`);
    assert.ok(took < 5000, `${name} took ${took} ms`);
    assert.ok(r.out.split('\n').length < 200, `${name} printed ${r.out.split('\n').length} lines`);
    assert.ok(!/stack scan failed|cannot read the project/.test(`${r.out}${r.err}`), name);
  }
  console.log(`slowest reader: ${slowest(times).join(', ')} ms`);
});

test('an include of .ENV in any case is noted and not opened, and a missing folder is called what it is', (t) => {
  const root = tempProject(t);
  put(root, 'requirements.txt', '-r .ENV\n-r Prod.Env\nredis\n');
  put(root, '.ENV', 'SECRET_TOKEN_QQQ=1\n');
  const r = scanStack(root);
  assert.deepEqual(r.unread.map(reasonIn), [
    'line 1: include points at an env file, not read',
    'line 2: include points at an env file, not read',
  ]);
  assert.ok(!r.inputs.some((f) => /env/i.test(f)));
  const missing = cli(join(root, 'nope'), 'stack');
  assert.match(missing.err, /cannot read the project folder/);
  assert.equal(cli(root, 'stack').code, 0);
});

const SPACES = (n: number) => ' '.repeat(n);
const WORD = (n: number) => 'a'.repeat(n);
type Shapes = Readonly<Record<string, (n: number) => string>>;

const LINE_SHAPES: Readonly<Record<string, Shapes>> = {
  'requirements.txt': {
    whitespace: (n) => `a${SPACES(n)}x`,
    identifiers: (n) => WORD(n),
    brackets: (n) => `a[x${SPACES(n)}`,
  },
  'pyproject.toml': {
    whitespace: (n) => `[x${SPACES(n)}y`,
    identifiers: (n) => `dependencies = [${WORD(n)}`,
    quotes: (n) => `dependencies = ["${'\\"'.repeat(n / 2)}`,
  },
  'go.mod': { whitespace: (n) => `x${SPACES(n)}v`, identifiers: (n) => `require ${WORD(n)}` },
  'build.gradle': {
    whitespace: (n) => `dependencies {\nimplementation${SPACES(n)}"a:b"\n}`,
    identifiers: (n) => `dependencies {\nimplementation ${WORD(n)}\n}`,
  },
  Gemfile: {
    whitespace: (n) => `group${SPACES(n)}:test`,
    gem: (n) => `gem${SPACES(n)}x`,
    identifiers: (n) => `gem '${WORD(n)}`,
  },
  '.env': { whitespace: (n) => `A${SPACES(n)}=`, identifiers: (n) => `${WORD(n)}_URL=x` },
  'a.py': {
    whitespace: (n) => `import${SPACES(n)}x`,
    identifiers: (n) => `from ${WORD(n)}`,
    imports: (n) => `from a import (${';'.repeat(n)}`,
    names: (n) => `from a import (;import b${',b'.repeat(n / 2 - 5)}`,
  },
  'a.js': {
    whitespace: (n) => `import${SPACES(n)}x`,
    identifiers: (n) => `const ${WORD(n)} = require(`,
  },
  'docker-compose.yml': {
    whitespace: (n) => `services:\n  a:${SPACES(n)}x`,
    identifiers: (n) => `services:\n  ${WORD(n)}:`,
    closers: (n) => `services:\n  a: ${'}'.repeat(n / 2)}${'{'.repeat(n / 2)}`,
  },
};
const SIDE_FILES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'a.py': { 'requirements.txt': 'redis\n' },
  'a.js': { 'package.json': '{"dependencies":{"ioredis":"5"}}' },
  'pyproject.toml': {},
  '.env': { 'a.js': 'x\n' },
};
const POM_SHAPES: Shapes = {
  'comment closers first': (n) => `${'-->'.repeat(n / 3)}${'<!--'.repeat(n / 4)}`,
  'dependencies closers first': (n) =>
    `${'</dependencies>'.repeat(n / 15)}${'<dependencies>'.repeat(n / 14)}`,
  'build closers first': (n) => `${'</build>'.repeat(n / 8)}${'<build>'.repeat(n / 7)}`,
  'whitespace in a tag': (n) =>
    `<project><dependencies><dependency${SPACES(n)}></dependency></dependencies></project>`,
  'long identifiers': (n) => `<project><${WORD(n)}></${WORD(n)}></project>`,
  'unclosed openers': (n) => '<a>'.repeat(n / 3),
  'many dependencies on one line': (n) =>
    `<project><dependencies>${'<dependency><groupId>g</groupId><artifactId>p</artifactId></dependency>'.repeat(n / 70)}</dependencies></project>`,
};

test('long runs of spaces, of identifier characters and closers before openers cannot slow any reader', (t) => {
  const times: [string, number][] = [['', 0]];
  const run = (name: string, files: Readonly<Record<string, string>>) => {
    const root = tempProject(t);
    for (const [file, text] of Object.entries(files)) put(root, file, text);
    const started = Date.now();
    const r = cli(root, 'stack');
    const took = Date.now() - started;
    times.push([name, took]);
    assert.equal(r.code, 0, `${name}: ${r.err}`);
    assert.ok(took < 5000, `${name} took ${took} ms`);
    assert.ok(r.out.split('\n').length < 200, `${name} printed ${r.out.split('\n').length} lines`);
    assert.ok(!/stack scan failed|cannot read the project/.test(`${r.out}${r.err}`), name);
    return r;
  };
  for (const [file, shapes] of Object.entries(LINE_SHAPES)) {
    for (const [shape, make] of Object.entries(shapes)) {
      const side = SIDE_FILES[file] ?? {};
      const one = run(`${file} ${shape}, one line`, { ...side, [file]: make(990_000) });
      assert.match(one.out, /lines over 4,096 characters not read/);
      run(`${file} ${shape}, 4,000-character lines`, {
        ...side,
        [file]: Array.from({ length: 240 }, () => make(3_900)).join('\n'),
      });
    }
  }
  for (const [shape, make] of Object.entries(POM_SHAPES)) {
    const body = make(990_000);
    run(`pom ${shape}`, { 'pom.xml': body.length > 990_000 ? body.slice(0, 990_000) : body });
    run(`pom ${shape}, in short lines`, { 'pom.xml': make(990_000).replace(/(.{3900})/g, '$1\n') });
  }
  console.log(`slowest hostile case: ${slowest(times).join(', ')} ms`);
});

test('a line of 4,096 characters is read and one of 4,097 is not, with one note per file', (t) => {
  const root = tempProject(t);
  const exact = `redis ${' '.repeat(4096 - 'redis '.length - 1)}#`;
  assert.equal(exact.length, 4096);
  put(
    root,
    'requirements.txt',
    `${exact}\npika\n${'x'.repeat(4097)}\nnats-py\n${'y'.repeat(5000)}\n`,
  );
  put(root, 'a.py', 'import redis, pika, nats\n');
  const r = scanStack(root);
  assert.deepEqual(names(r).sort(), ['cache: redis', 'queue: nats', 'queue: rabbitmq']);
  assert.deepEqual(r.unread, [
    { file: 'requirements.txt', reason: 'lines over 4,096 characters not read' },
  ]);
  put(root, '0.py', `import nats${' '.repeat(5000)}\n`);
  assert.deepEqual(
    scanStack(root)
      .unread.map((u) => u.file)
      .sort(),
    ['0.py', 'requirements.txt'],
  );
});

test('the pom reader walks tags once: out-of-order closers are a note, and values and lines are right', () => {
  assert.throws(
    () => readPom('<project></dependencies><dependencies></project>'),
    /closed out of order/,
  );
  assert.throws(() => readPom('<project><a></project>'), /out of order/);
  assert.throws(() => readPom('<project><a>'), /never closed/);
  assert.throws(() => readPom('<project><!-- <a></project>'), /never closed/);
  assert.throws(() => readPom('<project></project></project>'), /out of order/);
  const pom =
    '<?xml version="1.0"?>\n<project xmlns="x">\n<artifactId>app</artifactId>\n<dependencies>\n  <dependency>\n    <groupId> g </groupId>\n    <!-- <artifactId>ghost</artifactId> -->\n    <artifactId>real</artifactId>\n    <exclusions><exclusion><artifactId>no</artifactId></exclusion></exclusions>\n  </dependency>\n  <dependency><groupId>h</groupId><artifactId>skip</artifactId><scope>test</scope></dependency>\n  <dependency><groupId>i</groupId></dependency>\n  <dependency/>\n</dependencies>\n</project>\n';
  const problems: string[] = [];
  assert.deepEqual(readPom(pom, problems), { name: 'app', deps: [{ pkg: 'g:real', line: 8 }] });
  assert.deepEqual(problems, ['line 12: a dependency without a group and an artifact']);
});

test('a requirements file follows at most 50 includes and says the rest were not followed', (t) => {
  const root = tempProject(t);
  const lines = [];
  for (const i of range(60)) {
    put(root, `r/f${i}.txt`, `pkg${i}\n`);
    lines.push(`-r r/f${i}.txt`);
  }
  put(root, 'requirements.txt', `${lines.join('\n')}\n`);
  const r = cli(root, 'stack');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /more than 50 includes, the rest not followed/);
  const json = parsed(readFileSync(join(root, '.phaseproof', 'stack.json'), 'utf8'), isRecord);
  assert.ok(checked(json['inputs'], listOfKind(isText)).includes('r/f49.txt'));
  assert.ok(!checked(json['inputs'], listOfKind(isText)).includes('r/f50.txt'));
});
