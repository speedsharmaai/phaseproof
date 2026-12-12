import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexSkills } from '../scripts/lib/install.mjs';
import { canon, formatStack, scanStack, staleStack } from '../scripts/lib/stack.mjs';
import { Unreadable, parseDocs, parseYaml, entry, value, scalar, items } from '../scripts/lib/stack-yaml.mjs';
import { readCompose, readComposer, readEnv, readGemfile, readGoMod, readGradle, readNpm, readPom, readPyproject, readRequirements, readSpec } from '../scripts/lib/stack-read.mjs';
import { cli, gitProject, put, readAll, tempProject } from './helpers.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/stacks/', import.meta.url));
const NAMES = ['node-orders', 'py-billing', 'next-chat'];
const expected = (name) => JSON.parse(readFileSync(join(FIXTURES, name, 'expected.json'), 'utf8'));
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function fixtureCopy(t, name) {
  const root = tempProject(t);
  cpSync(join(FIXTURES, name), root, { recursive: true, filter: (src) => !/^\.env/.test(src.split(/[\\/]/).pop()) });
  const { envFile } = expected(name);
  writeFileSync(join(root, envFile), readFileSync(join(FIXTURES, name, 'env.fixture')));
  return root;
}

const pair = (e) => `${e.kind}: ${e.name}`;

function checkLine(root, file, line) {
  const lines = readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n').split('\n');
  assert.ok(Number.isInteger(line) && line >= 1 && line <= lines.length, `${file}:${line} is past the end of the file`);
  assert.ok(lines[line - 1].trim(), `${file}:${line} is a blank line`);
}

function stackOf(root) {
  const r = cli(root, 'stack');
  assert.equal(r.code, 0, r.err);
  return { ...r, json: JSON.parse(readFileSync(join(root, '.phaseproof/stack.json'), 'utf8')) };
}

let found = 0;
let planted = 0;

for (const name of NAMES) {
  test(`${name}: every planted entry is found, nothing else is a dependency, the decoy is listed apart`, (t) => {
    const want = expected(name);
    const root = fixtureCopy(t, name);
    const { out, err, json } = stackOf(root);
    const got = json.entries.map(pair).sort();
    const exp = want.entries.map(pair).sort();
    planted += exp.length;
    found += exp.filter((p) => got.includes(p)).length;
    assert.deepEqual(got, exp);
    assert.deepEqual(json.unused.map((u) => u.package), want.unused);
    for (const decoy of want.unused) {
      assert.ok(!json.entries.some((e) => e.evidence.some((x) => x.note?.startsWith(decoy))), `${decoy} is not evidence for any entry`);
      assert.match(out, new RegExp(`installed, not used[^\\n]*\\n(?:.*\\n)*  ${decoy}\\b`));
    }
    assert.deepEqual(json.unread, []);
    assert.ok(json.entries.every((e) => e.strength === 'strong'), json.entries.filter((e) => e.strength !== 'strong').map(pair).join(', '));

    const lines = [...json.entries.flatMap((e) => [...e.evidence, ...(e.operations ?? [])]), ...json.unused];
    assert.ok(lines.length > 15);
    for (const x of lines) checkLine(root, x.file, x.line);
    const printed = out.split(/\s+/).filter((tok) => /^[^\s:]+:\d+$/.test(tok));
    assert.ok(printed.length >= json.entries.length);
    for (const tok of printed) checkLine(root, tok.slice(0, tok.lastIndexOf(':')), Number(tok.slice(tok.lastIndexOf(':') + 1)));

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

test('21 of 21 planted entries are found across the three fixtures, and the three expected.json files add up', () => {
  const total = NAMES.reduce((n, name) => n + expected(name).entries.length, 0);
  assert.equal(total, 21);
  assert.equal(planted, 21);
  assert.equal(found, 21);
  console.log(`${found} of ${planted} planted entries found`);
});

test('env.fixture is never read as an env file, a real .env is', (t) => {
  const root = tempProject(t);
  put(root, 'env.fixture', 'GHOST_URL=http://ghost\n');
  assert.deepEqual(scanStack(root).entries, []);
  put(root, '.env', 'GHOST_URL=http://ghost\n');
  const got = scanStack(root).entries;
  assert.deepEqual(got.map(pair), ['outside API: ghost']);
  assert.equal(got[0].strength, 'weak');
});

test('env files give key names only: connection-looking keys become entries, no value is kept', () => {
  assert.deepEqual(readEnv('# note\nA_URL=secret-1\nexport B_HOST = secret-2\n\nnot a pair\n c=3\n'), [{ key: 'A_URL', line: 2 }, { key: 'B_HOST', line: 3 }, { key: 'c', line: 6 }]);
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
  const root = parseYaml('# top\na: 1 # c\nb:\n  - x\n  - "y: z"\n  - k: v\n    m: \'it\'\'s\'\nc:\n- p\n- q\nd: [1, "2", three]\ne: {}\nf:\n  g: http://h:80/p\n');
  assert.equal(scalar(value(root, 'a')), '1');
  assert.equal(entry(root, 'b').line, 3);
  const b = items(value(root, 'b'));
  assert.deepEqual([scalar(b[0]), scalar(b[1]), scalar(value(b[2], 'k')), scalar(value(b[2], 'm'))], ['x', 'y: z', 'v', "it's"]);
  assert.deepEqual(items(value(root, 'c')).map(scalar), ['p', 'q']);
  assert.deepEqual(items(value(root, 'd')).map(scalar), ['1', '2', 'three']);
  assert.deepEqual(value(root, 'e').entries, []);
  assert.equal(scalar(value(value(root, 'f'), 'g')), 'http://h:80/p');
  assert.equal(entry(value(root, 'f'), 'g').line, 14);
  const docs = parseDocs('---\na: 1\n---\nb: 2\n---\nc: |\n  x\n');
  assert.equal(entry(docs[0].node, 'a').line, 2);
  assert.equal(entry(docs[1].node, 'b').line, 4);
  assert.match(docs[2].error, /line 6/);
  assert.equal(parseYaml(''), null);
});

test('the yaml reader refuses what it does not understand, with the line', () => {
  for (const [text, line] of [
    ['a: |\n  text\n', 1],
    ['a: &x 1\n', 1],
    ['a: *x\n', 1],
    ['a: !!str b\n', 1],
    ['a: {b: 1}\n', 1],
    ['a:\n\tb: 1\n', 2],
    ['a: b: c\n', 1],
    ['a: b\n  continues\n', 2],
    ['a: "open\n', 1],
    ['a: [1, [2]]\n', 1],
    ['- a\nb: 1\n', 2],
    ['just text\n', 1],
    ['? complex\n', 1],
  ]) {
    assert.throws(() => parseYaml(text), (e) => e instanceof Unreadable && e.message.startsWith(`line ${line}:`), text);
  }
});

test('a file the scanner cannot read is named, and the rest is still mapped', (t) => {
  const root = tempProject(t);
  put(root, 'docker-compose.yml', 'services:\n  db:\n    image: postgres:16\n    command: |\n      run it\n');
  put(root, 'other/docker-compose.yml', 'services:\n  cache:\n    image: redis:7\n');
  const r = cli(root, 'stack');
  assert.equal(r.code, 0);
  assert.match(r.out, /could not read docker-compose\.yml: line 4: "\|"/);
  assert.match(r.out, /redis {2}other/);
  assert.ok(!/postgres/.test(r.out));
});

test('a Helm template and a JSON spec are named, not guessed', (t) => {
  const root = tempProject(t);
  put(root, 'chart/templates/deploy.yaml', 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}\n');
  put(root, 'openapi.json', '{"openapi":"3.0.0"}');
  const out = cli(root, 'stack').out;
  assert.match(out, /could not read chart\/templates\/deploy\.yaml: a Helm template/);
  assert.match(out, /could not read openapi\.json: JSON specs are not read/);
});

test('compose: services, images, ports, depends_on and the build context are read', () => {
  const got = readCompose('services:\n  shop:\n    build: .\n    depends_on: [db, cache]\n  db:\n    image: "postgres:16"\n    ports:\n      - "5432:5432"\n  api:\n    build:\n      context: ./api\n    depends_on:\n      db:\n        condition: service_started\n');
  assert.deepEqual(got[0], { name: 'shop', line: 2, image: undefined, imageLine: undefined, build: { context: '.', line: 3 }, depends: ['db', 'cache'], ports: [] });
  assert.deepEqual([got[1].image, got[1].imageLine, got[1].ports], ['postgres:16', 6, ['5432:5432']]);
  assert.deepEqual([got[2].build, got[2].depends], [{ context: './api', line: 10 }, ['db']]);
});

test('compose: the service built from the project is the app, another built service is an own service', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"name":"shop"}');
  put(root, 'docker-compose.yml', 'services:\n  shop:\n    build: .\n  billing:\n    build: ./billing\n');
  const r = scanStack(root);
  assert.deepEqual(r.entries.map(pair), ['own service: billing']);
  assert.deepEqual(r.built.map((b) => [b.service, b.app]), [['shop', true], ['billing', false]]);
});

test('kubernetes and helm: workloads, infra images, disabled charts, own services only when an env key names them', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"name":"web"}');
  put(root, '.env', 'LEDGER_URL=x\n');
  put(root, 'k8s/a.yaml', 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ledger\nspec:\n  template:\n    spec:\n      containers:\n        - name: c\n          image: reg.io/acme/ledger:1\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: sidecar\nspec:\n  template:\n    spec:\n      containers:\n        - image: reg.io/acme/sidecar:1\n---\napiVersion: batch/v1\nkind: CronJob\nmetadata:\n  name: sweep\nspec:\n  jobTemplate:\n    spec:\n      template:\n        spec:\n          containers:\n            - image: redis:7\n');
  put(root, 'values.yaml', 'mongodb:\n  image: bitnami/mongodb:7\nkafka:\n  enabled: false\n  image:\n    repository: bitnami/kafka\n');
  const r = scanStack(root);
  assert.deepEqual(r.entries.map(pair).sort(), ['cache: redis', 'database: mongodb', 'own service: ledger']);
  assert.deepEqual(r.entries.find((e) => e.name === 'ledger').evidence.map((x) => `${x.type}:${x.file}:${x.line}`), ['env:.env:1', 'kubernetes:k8s/a.yaml:4']);
});

test('openapi and asyncapi: names, operations, and a spec that matches nothing is only noted', () => {
  const api = readSpec('openapi: 3.0.0\ninfo:\n  title: Pay API\npaths:\n  /a:\n    get:\n      x: 1\n    parameters: []\n  /b/{id}:\n    post:\n      x: 1\n    delete:\n      x: 1\n');
  assert.deepEqual([api.type, api.title, api.titleLine], ['openapi', 'Pay API', 3]);
  assert.deepEqual(api.operations.map((o) => [o.op, o.line]), [['GET /a', 6], ['POST /b/{id}', 10], ['DELETE /b/{id}', 12]]);
  const ev = readSpec('asyncapi: 2.6.0\ninfo:\n  title: Ev\nservers:\n  s:\n    protocol: kafka\nchannels:\n  a.b:\n    publish:\n      operationId: pub\n  c:\n    subscribe: {}\n');
  assert.equal(ev.protocol, 'kafka');
  assert.deepEqual(ev.channels.map((c) => [c.name, c.line, c.operations.map((o) => o.op)]), [['a.b', 8, ['publish pub']], ['c', 11, ['subscribe']]]);
});

test('a spec with no matching dependency is listed apart, not as a dependency', (t) => {
  const root = tempProject(t);
  put(root, 'api.yaml', 'openapi: 3.0.0\ninfo:\n  title: Our Own API\npaths:\n  /x:\n    get:\n      x: 1\n');
  put(root, 'events.yaml', 'asyncapi: 2.6.0\ninfo:\n  title: E\nservers:\n  s:\n    protocol: kafka\nchannels:\n  t:\n    publish: {}\n');
  const r = scanStack(root);
  assert.deepEqual(r.entries, []);
  assert.deepEqual(r.specs.map((s) => s.file), ['api.yaml', 'events.yaml']);
  assert.match(formatStack(r), /specs that match no dependency/);
});

test('the manifest readers return package names with their lines', () => {
  assert.deepEqual(readNpm('{\n  "name": "n",\n  "dependencies": {\n    "a": "1",\n    "@s/b": "2"\n  },\n  "devDependencies": {\n    "c": "1"\n  }\n}\n'), { name: 'n', deps: [{ pkg: 'a', line: 4 }, { pkg: '@s/b', line: 5 }] });
  assert.deepEqual(readNpm('{"dependencies":{"a":"1"}}').deps, [{ pkg: 'a', line: 1 }]);
  assert.throws(() => readNpm('{ nope'), Unreadable);
  assert.throws(() => readComposer('[]'), Unreadable);
  assert.deepEqual(readComposer('{\n "require": {\n  "php": ">=8",\n  "predis/predis": "^2"\n }\n}').deps.map((d) => [d.pkg, d.line]), [['php', 3], ['predis/predis', 4]]);
  assert.deepEqual(readRequirements('# c\nflask==2\n-r other.txt\nuvicorn[standard]>=0.3 ; python_version>"3"\nhttps://x/y.whl\nredis\nrequests # why\n').deps, [{ pkg: 'flask', line: 2 }, { pkg: 'uvicorn', line: 4 }, { pkg: 'redis', line: 6 }, { pkg: 'requests', line: 7 }]);
  const py = readPyproject('[project]\nname = "svc"\ndependencies = [\n  "pika>=1",\n  "redis",\n]\n[project.optional-dependencies]\ndev = ["pytest"]\n[tool.poetry.dependencies]\npython = "^3.11"\nhttpx = "^0.27"\n');
  assert.deepEqual([py.name, py.deps], ['svc', [{ pkg: 'pika', line: 4 }, { pkg: 'redis', line: 5 }, { pkg: 'httpx', line: 11 }]]);
  assert.deepEqual(readPyproject('[project]\ndependencies = ["a", "b"]\n').deps.map((d) => d.pkg), ['a', 'b']);
  assert.throws(() => readPyproject('[project]\ndependencies = dynamic\n'), Unreadable);
  assert.deepEqual(readGoMod('module example.com/svc\n\ngo 1.22\n\nrequire (\n\tgithub.com/segmentio/kafka-go v0.4.47\n\tgolang.org/x/sys v0.1.0 // indirect\n)\nrequire github.com/lib/pq v1.10.9\n'), { name: 'example.com/svc', deps: [{ pkg: 'github.com/segmentio/kafka-go', line: 6 }, { pkg: 'github.com/lib/pq', line: 9 }] });
  assert.deepEqual(readPom('<project>\n<artifactId>app</artifactId>\n<dependencies>\n<dependency>\n  <groupId>org.apache.kafka</groupId>\n  <artifactId>kafka-clients</artifactId>\n</dependency>\n<!-- <dependency><groupId>x</groupId><artifactId>y</artifactId></dependency> -->\n<dependency><groupId>junit</groupId><artifactId>junit</artifactId><scope>test</scope></dependency>\n</dependencies>\n</project>\n'), { name: 'app', deps: [{ pkg: 'org.apache.kafka:kafka-clients', line: 6 }] });
  assert.deepEqual(readGradle("dependencies {\n  implementation 'org.postgresql:postgresql:42.7.0'\n  implementation(\"com.rabbitmq:amqp-client:5.20.0\")\n  testImplementation 'junit:junit:4'\n}\n").deps, [{ pkg: 'org.postgresql:postgresql', line: 2 }, { pkg: 'com.rabbitmq:amqp-client', line: 3 }]);
  assert.deepEqual(readGemfile("source 'https://rubygems.org'\ngem 'redis', '~> 5'\n  gem \"bunny\"\n").deps, [{ pkg: 'redis', line: 2 }, { pkg: 'bunny', line: 3 }]);
});

const LANG_CASES = [
  ['npm', 'package.json', '{"dependencies":{"kafkajs":"2"}}', 'src/a.ts', "import { Kafka } from 'kafkajs';\n", 'queue: kafka'],
  ['npm', 'package.json', '{"dependencies":{"ioredis":"5"}}', 'src/a.js', "const R = require('ioredis');\n", 'cache: redis'],
  ['pip', 'requirements.txt', 'psycopg2-binary==2\n', 'app/db.py', 'import os\nimport psycopg2\n', 'database: postgres'],
  ['pip', 'pyproject.toml', '[project]\ndependencies = ["pika"]\n', 'app/q.py', 'from pika import X\n', 'queue: rabbitmq'],
  ['go', 'go.mod', 'module m\nrequire github.com/nats-io/nats.go v1.0.0\n', 'main.go', 'import (\n\t"fmt"\n\tnats "github.com/nats-io/nats.go"\n)\n', 'queue: nats'],
  ['java', 'pom.xml', '<dependency><groupId>org.apache.kafka</groupId><artifactId>kafka-clients</artifactId></dependency>', 'src/main/java/A.java', 'package a;\nimport org.apache.kafka.clients.producer.Producer;\n', 'queue: kafka'],
  ['gradle', 'build.gradle', "dependencies {\n implementation 'redis.clients:jedis:5'\n}\n", 'src/A.kt', 'import redis.clients.jedis.Jedis\n', 'cache: redis'],
  ['php', 'composer.json', '{"require":{"predis/predis":"^2"}}', 'src/a.php', '<?php\nuse Predis\\Client;\n', 'cache: redis'],
  ['ruby', 'Gemfile', "gem 'bunny'\n", 'lib/q.rb', "require 'bunny'\n", 'queue: rabbitmq'],
];

for (const [lang, manifest, manifestText, source, sourceText, want] of LANG_CASES) {
  test(`${lang}: the first import line is found and tests and vendored folders are skipped`, (t) => {
    const root = tempProject(t);
    put(root, manifest, manifestText);
    put(root, source.replace(/(^|\/)([^/]+)$/, '$1a_test_first/$2').replace('a_test_first/', 'tests/'), sourceText);
    put(root, 'vendor/x/' + source.split('/').pop(), sourceText);
    put(root, 'node_modules/x/' + source.split('/').pop(), sourceText);
    let r = scanStack(root);
    assert.deepEqual(r.entries, [], 'only a test and vendored folders import it');
    assert.equal(r.unused.length, 1);
    put(root, source, sourceText);
    r = scanStack(root);
    assert.deepEqual(r.entries.map(pair), [want]);
    const imp = r.entries[0].evidence.find((x) => x.type === 'import');
    assert.equal(imp.file, source);
    assert.equal(readFileSync(join(root, imp.file), 'utf8').split('\n')[imp.line - 1].trim().length > 0, true);
    assert.equal(r.entries[0].strength, 'weak', 'a package and its import alone are one source');
    assert.equal(r.unused.length, 0);
  });
}

test('a package whose service the compose file declares is not "unused" even without an import line', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"dependencies":{"pg":"8"}}');
  put(root, 'docker-compose.yml', 'services:\n  db:\n    image: postgres:16\n');
  const r = scanStack(root);
  assert.deepEqual(r.unused, []);
  assert.deepEqual(r.entries.map((e) => [pair(e), e.strength, e.evidence.map((x) => x.type)]), [['database: postgres', 'strong', ['compose', 'package']]]);
});

test('a package alone is weak, and http clients are never dependencies', (t) => {
  const root = tempProject(t);
  put(root, 'package.json', '{"dependencies":{"pg":"8","axios":"1","got":"14"}}');
  put(root, 'index.js', "import pg from 'pg';\nimport axios from 'axios';\n");
  const r = scanStack(root);
  assert.deepEqual(r.entries.map((e) => [pair(e), e.strength]), [['database: postgres', 'weak']]);
  assert.deepEqual(r.unused.map((u) => u.package), ['got']);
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
  assert.deepEqual(r.entries.map((e) => [e.name, e.folder, e.evidence.map((x) => x.file).includes('services/b/.env')]), [['redis', 'services/a', false], ['redis', 'services/b', true]]);
  for (const e of r.entries) assert.ok(e.evidence.some((x) => x.file === 'docker-compose.yml'));
  assert.ok(r.entries[1].evidence.find((x) => x.type === 'import').file.startsWith('services/b/'));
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
  assert.deepEqual([r.entries, r.unused, r.unread], [[], [], []]);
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
  assert.equal(JSON.parse(readFileSync(join(root, '.phaseproof/stack.json'), 'utf8')).version, 1);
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
  assert.ok(staleStack(root).length === 0);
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
  const warnings = cli(root, 'doctor').out.split('\n').filter((l) => /stack\.json/.test(l));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^warn .*\.phaseproof\/stack\.json is older than docker-compose\.yml/);
  utimesSync(join(root, 'package.json'), later, later);
  assert.match(cli(root, 'doctor').out, /older than (?:docker-compose\.yml|package\.json) and 1 more/);
  const earlier = new Date(Date.now() - 60_000);
  for (const f of ['docker-compose.yml', 'package.json']) utimesSync(join(root, f), earlier, earlier);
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
  assert.deepEqual(heads.slice(-3), ['Outside APIs and their contracts', 'Installed, not used', 'Not sure about']);
  assert.match(template, /\| Name \| What the code uses it for \| Where \|/);
  assert.match(read('skills/kickoff/SKILL.md'), /\/phaseproof:stack/);
  assert.match(read('README.md'), /stack\.json/);
  assert.match(read('README.md'), /docs\/stack\.md/);
  assert.match(read('PRIVACY.md'), /stack\.json/);
  assert.match(read('PRIVACY.md'), /docs\/stack\.md/);
  assert.ok(!codexSkills().some((s) => s.name === 'phaseproof-stack'));
  assert.match(read('README.md'), /Codex.*phaseproof stack/s);
});

test('the release is 0.14.0 in both manifests and the changelog', () => {
  assert.equal(JSON.parse(read('package.json')).version, '0.14.0');
  assert.equal(JSON.parse(read('package.json')).private, true);
  assert.equal(JSON.parse(read('.claude-plugin/plugin.json')).version, '0.14.0');
  assert.match(read('CHANGELOG.md'), /^# Changelog\n\n## 0\.14\.0 /);
});
