// What each source of the stack map reads out of the text of a file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canon, serviceOfImage } from '../src/stack/canon';
import { foldersOver, folderOf, isRelated, isWithin } from '../src/stack/folders';
import {
  isConfig,
  isDevRequirements,
  isEnvFile,
  isTestPath,
  manifestKind,
  sourceEcosystem,
} from '../src/stack/names';
import { configFinding } from '../src/stack/sources/config';
import { declaring, envKeys, appNames } from '../src/stack/sources/declared';
import { composeFinding, helmFinding, kubeFinding } from '../src/stack/sources/deploy';
import { envFinding, specFinding } from '../src/stack/sources/described';
import { importPattern, pipModule } from '../src/stack/sources/import-lines';
import { isReadWhole, manifestFinding } from '../src/stack/sources/manifest';
import { pythonImports } from '../src/stack/sources/python-imports';
import { withoutStrings } from '../src/stack/sources/python-strings';
import { bundlerLine, importLines, wordsOf } from '../src/stack/sources/search';
import { foundImport, hasUnusedKey, indexKeys, newSeen, noteUses } from '../src/stack/sources/seen';
import { importedAs, kindOf, packageKey, serviceNamed } from '../src/stack/table';
import { capLines, capText, decode } from '../src/stack/text';
import { field, textValue } from '../src/kernel';
import type { ConfigFinding, ManifestFile } from '../src/stack/findings';
import type { Dependency } from '../src/stack/readers/read';
import type { Ecosystem } from '../src/stack/table';
import { first, must } from './guards';

const dep = (pkg: string, line = 1, more: Partial<Dependency> = {}): Dependency => ({
  pkg,
  line,
  ...more,
});
const manifest = (
  folder: string,
  deps: readonly Dependency[],
  more: Partial<ManifestFile> = {},
): ManifestFile => ({
  file: folder === '.' ? 'package.json' : `${folder}/package.json`,
  folder,
  name: null,
  ecosystem: 'npm',
  deps,
  ...more,
});
const key = (name: string, folder = '.') => ({
  key: `${name.toUpperCase()}_URL`,
  line: 1,
  file: folder === '.' ? 'app.env' : `${folder}/app.env`,
  folder,
  name,
});

test('one name for a service, however it is written', () => {
  assert.equal(canon('NEXT_PUBLIC_REDIS_URL'), 'redis');
  assert.equal(canon('ordersApiKey'), 'orders');
  assert.equal(canon('payments-api-url'), 'payments');
  assert.equal(canon('url'), 'url', 'the first word stays');
  assert.equal(canon('api-host'), 'api');
  assert.equal(canon(undefined), 'undefined');
});

test('the service of an image and of a package', () => {
  assert.equal(serviceOfImage('docker.io/library/Redis:7@sha256:aa'), 'redis');
  assert.equal(serviceOfImage(undefined), undefined);
  assert.equal(packageKey('go', 'github.com/redis/go-redis/v9'), 'redis');
  assert.equal(packageKey('pip', 'Kafka_Python'), 'kafka');
  assert.equal(packageKey('npm', 'left-pad'), undefined);
  assert.equal(kindOf('redis'), 'cache');
  assert.equal(serviceNamed('constructor'), undefined);
  assert.equal(importedAs('pip', 'no-such'), undefined);
});

test('files are told apart by name and path', () => {
  assert.equal(manifestKind('requirements-prod.txt'), 'requirements');
  assert.equal(manifestKind('build.gradle.kts'), 'gradle');
  assert.equal(isDevRequirements('requirements_test.txt'), true);
  assert.equal(isDevRequirements('requirements.txt'), false);
  assert.equal(isEnvFile('local.env'), true);
  assert.equal(isConfig('a.YML'), true);
  assert.equal(isConfig('a.ts'), false);
  assert.equal(sourceEcosystem('a.kts'), undefined);
  assert.equal(sourceEcosystem('a.mts'), 'npm');
  assert.equal(isTestPath('src/test_a.py'), true);
  assert.equal(isTestPath('src/latest_a.py'), false);
});

test('folders', () => {
  assert.equal(folderOf('a/b/c.ts'), 'a/b');
  assert.equal(folderOf('c.ts'), '.');
  assert.equal(isRelated('a', 'a/b'), true);
  assert.equal(isRelated('a/b', 'a'), true);
  assert.equal(isRelated('a', 'ab'), false);
  assert.equal(isWithin('a', 'ab/c'), false);
  assert.equal(isWithin('.', 'ab/c'), true);
  assert.deepEqual(foldersOver('a/b/c.ts'), ['.', 'a', 'a/b']);
});

test('bytes are read by their byte order mark, and long lines are left out', () => {
  assert.equal(decode(Buffer.from([0xef, 0xbb, 0xbf, 0x61])), 'a');
  assert.equal(decode(Buffer.from([0xff, 0xfe, 0x61, 0, 0x62])), 'a');
  assert.equal(decode(Buffer.from([0xfe, 0xff, 0, 0x61])), 'a');
  const long = 'x'.repeat(4097);
  assert.deepEqual(capLines(['a', long]), { lines: ['a', ''], isLong: true });
  assert.deepEqual(capText(`${'x'.repeat(4096)}\nb`), {
    text: `${'x'.repeat(4096)}\nb`,
    isLong: false,
  });
  assert.deepEqual(capText(`${long}\nb`), { text: '\nb', isLong: true });
});

test('the line that imports a package, in each language', () => {
  const imports = (ecosystem: Ecosystem, pkg: string, line: string) =>
    must(importPattern(ecosystem, pkg)).test(line);
  assert.equal(imports('npm', 'pg', "const x = require('pg/lib')"), true);
  assert.equal(imports('npm', 'pg', "import x from 'pg-pool'"), false);
  assert.equal(imports('go', 'a.io/b', '\tx "a.io/b/c"'), true);
  assert.equal(imports('maven', 'com.stripe:stripe-java', 'import com.stripe.Stripe;'), true);
  assert.equal(imports('composer', 'stripe/stripe-php', 'new \\Stripe\\Client()'), true);
  assert.equal(imports('gem', 'pg', "require 'pg'"), true);
  assert.equal(importPattern('pip', 'redis'), null);
  assert.equal(pipModule('Some-Thing'), 'some_thing');
});

test('python: strings and comments are not code', () => {
  assert.deepEqual(
    withoutStrings([
      'a = "x # y" # z',
      "b = 'it\\",
      "s' + c",
      '"""',
      'import no',
      '""" ; d',
      'e = "open',
      'f',
    ]),
    ['a = "" ', 'b = ""', ' + c', '""', '', ' ; d', 'e = ""', 'f'],
  );
  assert.deepEqual(
    pythonImports([
      'import os, redis.x as r',
      'from a import (',
      ' b,',
      ') ; import late',
      'import os',
    ]),
    [
      { line: 1, top: 'os' },
      { line: 1, top: 'redis' },
      { line: 2, top: 'a' },
      { line: 4, top: 'late' },
    ],
  );
});

test('what is declared: known, shipped packages once, and env keys that can name a service', () => {
  const { wanted } = first(
    declaring([
      manifest('.', [dep('pg'), dep('pg', 2), dep('left-pad'), dep('ioredis', 3, { dev: true })]),
    ]),
  );
  assert.deepEqual(
    wanted.map((each) => [each.dep.line, each.key, each.module]),
    [[1, 'postgres', null]],
  );
  const own = appNames([manifest('.', [], { name: 'shop' }), manifest('a', [])]);
  const keys = envKeys(
    [
      {
        file: 'app.env',
        folder: '.',
        keys: [
          { key: 'REDIS_URL', line: 1 },
          { key: 'REDIS_URL', line: 2 },
          { key: 'SHOP_URL', line: 3 },
          { key: 'API_URL', line: 4 },
          { key: 'DEBUG', line: 5 },
        ],
      },
    ],
    own,
  );
  assert.deepEqual(
    keys.map((each) => [each.name, each.line]),
    [['redis', 1]],
  );
});

test('one source file is searched for what is wanted', () => {
  const { wanted } = first(declaring([manifest('.', [dep('pg'), dep('ioredis')])]));
  assert.deepEqual(
    [...importLines(['', "import 'pg'"], wanted, 'npm')].map(([each, line]) => [each.key, line]),
    [['postgres', 2]],
  );
  assert.deepEqual(wordsOf('a.B_1 + "c"'), ['a', 'B_1', 'c']);
  assert.equal(bundlerLine(['x', '  Bundler.require(*Rails.groups)']), 2);
  assert.equal(bundlerLine(['# Bundler.require']), 0);
});

test('a key is noted where a file under its folder first names it', () => {
  const near = key('redis', 'api');
  const keys = indexKeys([near]);
  const seen = newSeen();
  assert.equal(hasUnusedKey(keys, 'web/a.ts'), false);
  assert.equal(hasUnusedKey(keys, 'api/src/a.ts'), true);
  noteUses(seen, keys, { file: 'web/a.ts', line: 1, words: ['REDIS_URL'] });
  assert.equal(seen.uses.size, 0);
  noteUses(seen, keys, { file: 'api/a.ts', line: 2, words: ['REDIS_URL'] });
  noteUses(seen, keys, { file: 'api/b.ts', line: 3, words: ['REDIS_URL'] });
  assert.deepEqual(seen.uses.get(near), { file: 'api/a.ts', line: 2 });
  assert.equal(hasUnusedKey(keys, 'api/c.ts'), false);
});

test('Bundler loads every gem that is not marked otherwise', () => {
  const seen = newSeen();
  const gems = { manifest: manifest('.', []), wanted: [] };
  const gem = (one: Dependency) => ({ dep: one, key: 'postgres', pattern: null, module: null });
  seen.bundled.set(gems, { file: 'config/application.rb', line: 3 });
  assert.deepEqual(foundImport(seen, gems, gem(dep('pg'))), {
    file: 'config/application.rb',
    line: 3,
    note: 'Bundler.require',
  });
  assert.equal(foundImport(seen, gems, gem(dep('pg', 1, { noRequire: true }))), undefined);
  assert.equal(foundImport(newSeen(), gems, gem(dep('pg'))), undefined);
});

test('a configuration file goes to the source that can read it', () => {
  const holds = (file: string, text: string) => configFinding(file, text).holding?.kind;
  assert.equal(holds('a/app.env', 'X=1'), 'env');
  assert.equal(holds('package.json', '{}'), 'manifest');
  assert.equal(holds('x.yaml', 'openapi: 3\ninfo:\n  title: T\n'), 'specs');
  assert.equal(holds('x.yaml', 'services:\n  a:\n    image: redis\n'), 'compose');
  assert.equal(holds('values.yaml', 'services:\n  a: {}\n'), 'workloads');
  assert.equal(holds('d.yaml', 'apiVersion: v1\nkind: Pod\n'), 'workloads');
  assert.equal(holds('d.yaml', 'a: 1\n'), undefined);
  assert.deepEqual(configFinding('d.yaml', 'a: 1\n').inputs, []);
  assert.deepEqual(configFinding('package.json', '{').inputs, []);
  assert.match(textValue(field(configFinding('package.json', '{').unread[0], 'reason')), /./);
  assert.equal(
    field(configFinding('Gemfile', `gem 'pg'\n${'x'.repeat(5000)}`).unread[0], 'reason'),
    'lines over 4,096 characters not read',
  );
  assert.deepEqual(configFinding('package.json', `{"name":"${'x'.repeat(5000)}"}`).unread, []);
});

test('what each kind of configuration file finds', () => {
  assert.equal(isReadWhole('pom'), true);
  assert.equal(isReadWhole('gradle'), false);
  assert.equal(
    field(
      field(manifestFinding('a/go.mod', 'goMod', 'require x v1').holding, 'manifest'),
      'ecosystem',
    ),
    'go',
  );
  assert.equal(
    field(
      field(
        composeFinding('a/compose.yaml', 'services:\n  b:\n    image: redis\n').holding,
        'compose',
      ),
      'folder',
    ),
    'a',
  );
  const workloadType = (finding: ConfigFinding) =>
    field(field(finding.holding, 'workloads'), 'type');
  assert.equal(workloadType(helmFinding('values.yaml', 'a: 1')), 'helm');
  assert.equal(workloadType(kubeFinding('d.yaml', 'apiVersion: v1\nkind: Pod')), 'kubernetes');
  assert.equal(
    field(kubeFinding('d.yaml', '{{ a }}').unread[0], 'reason'),
    'a Helm template, which needs rendering first',
  );
  assert.deepEqual(specFinding('o.yaml', 'openapi: 3\ninfo:\n  title: T\n').inputs, ['o.yaml']);
  assert.deepEqual(envFinding('app.env', 'A=1').inputs, []);
});
