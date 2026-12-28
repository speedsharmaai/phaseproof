import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanStack } from './stack-calls';
import { Unreadable, entry, items, parseDocs, parseYaml, scalar, value } from '../src/stack';
import { readCompose as compose } from '../src/stack';
import { reading } from './stack-calls';

const readCompose = reading(compose);
import { cli, put, readAll, tempProject, range, slowest } from './helpers';
import { field, textValue } from '../src/kernel';
import type { Node } from '../src/stack';
import { first, last, must } from './guards';
import { entriesIn } from './stack-calls';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const unreadable = (text: string, re: RegExp) =>
  assert.throws(
    () => parseYaml(text),
    (e) => e instanceof Unreadable && re.test(e.message),
    text.slice(0, 60),
  );
const keys = (node: Node | null | undefined) => entriesIn(node).map((e) => e.key);

test('an anchor on a block map, a list and a scalar can be used again by alias, and the alias is the same node', () => {
  const root = parseYaml(
    'base: &base\n  image: redis:7\n  ports:\n    - "6379:6379"\nlist: &l\n  - a\n  - b\none: &one text\nuse:\n  x: *base\n  y: *l\n  z: *one\n  w: [*one, *one]\n',
  );
  const use = value(root, 'use');
  assert.equal(value(use, 'x'), value(root, 'base'));
  assert.equal(scalar(value(value(use, 'x'), 'image')), 'redis:7');
  assert.equal(entry(value(use, 'x'), 'image')?.line, 2);
  assert.deepEqual(items(value(use, 'y')).map(scalar), ['a', 'b']);
  assert.equal(scalar(value(use, 'z')), 'text');
  assert.deepEqual(items(value(use, 'w')).map(scalar), ['text', 'text']);
});

test('an anchor in a list item, on its own line or before a value, and an anchored flow map', () => {
  const root = parseYaml(
    'a:\n  - &first one\n  - &second\n    k: v\n  - *first\n  - *second\nb: &f { x: 1, y: [2, 3] }\nc: *f\n',
  );
  const a = items(value(root, 'a'));
  assert.deepEqual(
    [scalar(a[0]), scalar(value(a[1], 'k')), scalar(a[2]), scalar(value(a[3], 'k'))],
    ['one', 'v', 'one', 'v'],
  );
  assert.deepEqual(items(value(value(root, 'c'), 'y')).map(scalar), ['2', '3']);
});

test('merge keys: one map, a flow list of maps, explicit keys win, the earlier map wins', () => {
  const root = parseYaml(
    'a: &a\n  image: one\n  tag: a\nb: &b\n  image: two\n  extra: b\nuse1:\n  <<: *a\n  tag: mine\nuse2:\n  <<: [*a, *b]\n  own: 1\nuse3:\n  <<: [*a, *b]\nuse4:\n  - <<: *a\n    name: x\n',
  );
  const u1 = value(root, 'use1');
  assert.deepEqual([scalar(value(u1, 'image')), scalar(value(u1, 'tag'))], ['one', 'mine']);
  const u2 = value(root, 'use2');
  assert.deepEqual(keys(u2).sort(), ['extra', 'image', 'own', 'tag']);
  assert.equal(scalar(value(u2, 'image')), 'one');
  assert.deepEqual(keys(value(root, 'use3')).sort(), ['extra', 'image', 'tag']);
  assert.deepEqual(keys(items(value(root, 'use4'))[0]).sort(), ['image', 'name', 'tag']);
  assert.equal(keys(value(root, 'a')).length, 2);
});

test('a merge of something that is not a map, or an alias that is not defined, is a note', () => {
  unreadable('a: &a text\nb:\n  <<: *a\n', /^line 3: a merge key that is not a map/);
  unreadable('b:\n  <<: [*a]\n', /^line 2: an alias to an anchor that is not defined/);
  unreadable('b:\n  <<:\n', /^line 2: a merge key that is not a map/);
  unreadable('b:\n  <<: plain\n', /^line 2: a merge key that is not a map/);
  assert.deepEqual(keys(first(entriesIn(parseYaml('b:\n  "<<": 1\n'))).value), ['<<']);
});

test('an alias to an anchor that is missing, defined later, or its own parent is a note, never a cycle', () => {
  unreadable('a: *nope\n', /^line 1: an alias to an anchor that is not defined above it/);
  unreadable('a: *b\nb: &b 1\n', /^line 1: an alias to an anchor/);
  unreadable('a: &a\n  b: *a\n', /^line 2: an alias to an anchor/);
  unreadable('a: &a [1, *a]\n', /^line 1: an alias to an anchor/);
  unreadable('a: &a\n  - *a\n', /^line 2: an alias to an anchor/);
  unreadable('a: &a *a\n', /^line 1: an anchor on an alias/);
  unreadable('a: *\n', /^line 1: an alias name this reader does not understand/);
  unreadable('a: &\n', /^line 1: an anchor name this reader does not understand/);
  unreadable('a: *x y\n', /^line 1: an alias name/);
  unreadable('- &x k: v\n', /^line 1: a key this reader does not understand/);
});

test('an anchor of one document is not visible in the next', () => {
  const docs = parseDocs('a: &x 1\n---\nb: *x\n');
  assert.equal(first(docs).error, undefined);
  assert.match(textValue(docs[1]?.error), /^line 3: an alias to an anchor/);
});

test('one-line flow maps, with quotes, nesting and a trailing comma', () => {
  const root = parseYaml(
    'a: { x: 1, "y z": "q, r", \'k\': it\'s, e: }\nb: { n: { m: [1, { p: *z }] } }\nc: {}\nd: [ { a: 1 }, [2, 3], {} ]\ne: { u: http://h:80/p, }\nz: &z zed\n'.replace(
      '*z',
      'zed',
    ),
  );
  const a = value(root, 'a');
  assert.deepEqual(keys(a), ['x', 'y z', 'k', 'e']);
  assert.deepEqual(
    entriesIn(a).map((e) => scalar(e.value)),
    ['1', 'q, r', "it's", ''],
  );
  assert.equal(scalar(value(items(value(value(value(root, 'b'), 'n'), 'm'))[1], 'p')), 'zed');
  assert.deepEqual(entriesIn(value(root, 'c')), []);
  const d = items(value(root, 'd'));
  assert.deepEqual(
    [scalar(value(d[0], 'a')), items(d[1]).map(scalar), entriesIn(d[2]).length],
    ['1', ['2', '3'], 0],
  );
  assert.equal(scalar(value(value(root, 'e'), 'u')), 'http://h:80/p');
  assert.equal(entry(a, 'x')?.line, 1);
});

test('aliases work inside one-line collections', () => {
  const root = parseYaml('s: &s { image: redis:7 }\nt: [*s, *s]\nu: { v: *s }\n');
  assert.equal(items(value(root, 't'))[1], value(root, 's'));
  assert.equal(value(value(root, 'u'), 'v'), value(root, 's'));
});

test('flow collections nest 8 deep and no deeper, and what does not close on its line is a note', () => {
  const nest = (n: number) => `a: ${'['.repeat(n)}${']'.repeat(n)}\n`;
  assert.ok(parseYaml(nest(8)));
  unreadable(nest(9), /^line 1: a \[ \] or \{ \} collection nested too deeply/);
  unreadable(`a: ${'{x: '.repeat(9)}1${'}'.repeat(9)}\n`, /nested too deeply/);
  unreadable(`a: ${'['.repeat(100_000)}\n`, /nested too deeply/);
  unreadable('a: { x: 1, y: 2\n', /^line 1: a \{ \} map that does not end on its line/);
  unreadable('a: { x: 1,\n', /^line 1: a \{ \} map that does not end on its line/);
  unreadable('a: { x\n', /^line 1: a \{ \} entry that is not "key: value"|^line 1: a \{ \} map/);
  unreadable('a: [1, 2\n', /^line 1: a list that does not end on its line/);
  unreadable('a: [1, { x: 2 ]\n', /^line 1: /);
  unreadable('a: { x: 1 } tail\n', /^line 1: text after a closing bracket/);
  unreadable('a: { x: 1, x: 2 }\n', /^line 1: a key that appears twice/);
  unreadable('a: { x: 1 y: 2 }\n', /^line 1: /);
  unreadable('a: { <<: *a }\n', /^line 1: a merge key inside a \{ \} map/);
  unreadable('a: [1, , 2]\n', /^line 1: an empty item/);
  unreadable('a: [,]\n', /^line 1: an empty item/);
  unreadable('a: [x: y]\n', /^line 1: a value with ": " in it/);
  unreadable('a: [&x 1]\n', /^line 1: an anchor, a tag/);
  unreadable('a: [!!str 1]\n', /^line 1: an anchor, a tag/);
  unreadable('a: { "k" 1 }\n', /^line 1: a \{ \} entry that is not/);
  unreadable('a: { x: "open }\n', /^line 1: a quote that is never closed/);
});

test('block text under a key nothing reads is skipped by its indentation, and the node has no text', () => {
  const root = parseYaml(
    'command: |\n  one: two\n  - x\n    deeper: {\n\n  # not a comment inside\nentrypoint: >-\n  folded\nargs: |2+\n    kept\nx-note: &blk |\n  anchored text\nsummary: *blk\nhealthcheck:\n  test: |\n    deep\n  other: 1\nlist:\n  description:\n    - |\n      in a list\n  - k: 1\ng: 1\n'.replace(
      'list:\n  description:\n    - |\n      in a list\n  - k: 1\n',
      'description:\n  - |\n    in a list\n  - plain\n  - k: plain\n    j: 1\n',
    ),
  );
  assert.deepEqual(keys(root), [
    'command',
    'entrypoint',
    'args',
    'x-note',
    'summary',
    'healthcheck',
    'description',
    'g',
  ]);
  for (const k of ['command', 'entrypoint', 'args', 'x-note', 'summary']) {
    assert.equal(scalar(value(root, k)), undefined, k);
    assert.equal(field(value(root, k), 'unread'), true, k);
  }
  assert.equal(value(root, 'summary'), value(root, 'x-note'));
  assert.equal(field(value(value(root, 'healthcheck'), 'test'), 'unread'), true);
  const d = items(value(root, 'description'));
  assert.deepEqual(
    [field(d[0], 'unread'), scalar(d[1]), scalar(value(d[2], 'k')), scalar(value(d[2], 'j'))],
    [true, 'plain', 'plain', '1'],
  );
  assert.equal(entry(root, 'g')?.line, 24);
  unreadable('a: |x\n', /^line 1: block text this reader does not understand/);
});

test('block text under any other key is a note, and an unread node is never a value', () => {
  for (const [text, line] of [
    ['image: >-\n  postgres:16\n', 1],
    ['a:\n  image: |\n    nats:2\n', 2],
    ['title: |\n  x\n', 1],
    ['a:\n  - |\n    x\n', 2],
    ['a: &x |\n  y\n', 1],
    ['b:\n  repository: |\n    redis\n', 2],
  ] satisfies [string, number][]) {
    unreadable(text, new RegExp(`^line ${line}: block text, which this reader does not read$`));
  }
  const got = readCompose(
    'services:\n  db:\n    image: postgres:16\n    command: |\n      run\n    entrypoint:\n      - |\n        x\n',
  );
  assert.deepEqual([got[0]?.image, got[0]?.ports, got[0]?.depends], ['postgres:16', [], []]);
});

test('the four inputs that used to be named are still named, in the whole run', (t) => {
  const root = tempProject(t);
  put(root, 'docker-compose.yml', 'services:\n  db:\n    image: >-\n      postgres:16\n');
  put(
    root,
    'k8s/a.yaml',
    'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: a\nspec:\n  template:\n    spec:\n      containers:\n        - name: c\n          image: |\n            nats:2\n',
  );
  put(root, 'values.yaml', 'redis:\n  image:\n    repository: |\n      redis\n');
  put(root, 'api.yaml', 'openapi: 3.0.0\ninfo:\n  title: >-\n    Pay API\npaths: {}\n');
  const r = cli(root, 'stack');
  assert.equal(r.code, 0, r.err);
  for (const [file, line] of [
    ['docker-compose.yml', 3],
    ['k8s/a.yaml', 10],
    ['values.yaml', 3],
    ['api.yaml', 3],
  ] satisfies [string, number][]) {
    assert.match(
      r.out,
      new RegExp(
        `could not read ${file.replace('.', '\\.')}: line ${line}: block text, which this reader does not read`,
      ),
      file,
    );
  }
  assert.ok(!/Pay API|postgres|nats/.test(r.out));
});

test('a tab inside block text does not make the file unread, and a tab anywhere else still does', () => {
  const root = parseYaml('command: |\n    \tx\n  \ty\nb: 1\n');
  assert.equal(entry(root, 'b')?.line, 4);
  assert.ok(parseYaml('command: |\n\tx\n'));
  unreadable('command: |\n  x\nb:\n\tc: 1\n', /^line 4: a tab used as indentation/);
  unreadable('a:\n  \tb: 1\n', /^line 2: a tab used as indentation/);
  unreadable('a:\n  - x\n\t- y\n', /^line 3: /);
});

test('two merge keys in one map are a note', () => {
  unreadable(
    'a: &a { x: 1 }\nb: &b\n  y: 2\nc:\n  <<: *a\n  <<: *b\n',
    /^line 6: two merge keys in one map$/,
  );
});

test('tags are still a note', () => {
  for (const text of ['a: !!str b\n', 'a: !Ref x\n', '- !Sub y\n', 'a: &x !!str b\n'])
    unreadable(text, /a tag/);
});

test('compose: an anchored service shared by three services, with a merge key and a flow depends_on', () => {
  const got = readCompose(
    'x-svc: &svc\n  image: redis:7\n  depends_on: { db: { condition: service_healthy } }\nservices:\n  one: *svc\n  two:\n    <<: *svc\n    image: mongo:7\n  db: { image: "postgres:16" }\n',
  );
  assert.deepEqual(
    got.map((s) => [s.name, s.image, s.imageLine, s.depends]),
    [
      ['one', 'redis:7', 2, ['db']],
      ['two', 'mongo:7', 8, ['db']],
      ['db', 'postgres:16', 9, []],
    ],
  );
});

test('examples/orders: both files are read, mongodb, redis and kafka agree with the code, and the payments spec is read', () => {
  const r = scanStack(join(ROOT, 'examples/orders'));
  assert.deepEqual(r.unread, []);
  const named = (n: string) => r.entries.find((e) => e.name === n);
  for (const n of ['mongodb', 'redis', 'kafka']) {
    assert.equal(named(n)?.strength, 'strong', n);
    assert.ok(
      must(named(n)).evidence.some((x) => x.type === 'compose' && x.file === 'docker-compose.yml'),
      n,
    );
    assert.ok(
      must(named(n)).evidence.some((x) => x.type === 'import' || x.type === 'package'),
      n,
    );
  }
  assert.deepEqual(
    must(named('mongodb'))
      .evidence.filter((x) => x.type === 'compose')
      .map((x) => x.line),
    [4, 18],
  );
  assert.deepEqual(r.specs, [
    {
      file: 'openapi/payments.yaml',
      title: 'payments',
      type: 'openapi',
      operations: ['POST /v1/charges', 'GET /v1/charges/{id}'],
    },
  ]);
});

test('a billion-laughs file is stopped with a note, in well under a second', () => {
  const levels = ['a: &a0 [x, x, x, x, x, x, x, x, x]'];
  for (const i of range(12, 1))
    levels.push(
      `a${i}: &a${i} [${Array(9)
        .fill(`*a${i - 1}`)
        .join(', ')}]`,
    );
  const bomb = `${levels.join('\n')}\n`;
  const started = Date.now();
  unreadable(bomb, /^line \d+: too many aliases$/);
  const merges = ['m0: &m0 { a: 1, b: 2, c: 3 }'];
  for (const i of range(12, 1))
    merges.push(
      `m${i}: &m${i}\n  <<: [${Array(9)
        .fill(`*m${i - 1}`)
        .join(', ')}]\n  k${i}: [${Array(9)
        .fill(`*m${i - 1}`)
        .join(', ')}]`,
    );
  unreadable(`${merges.join('\n')}\n`, /too many aliases/);
  const blocks = ['l0: &l0\n  - x\n  - x'];
  for (const i of range(14, 1))
    blocks.push(`l${i}: &l${i}\n  - *l${i - 1}\n  - *l${i - 1}\n  - *l${i - 1}`);
  unreadable(`${blocks.join('\n')}\n`, /too many aliases/);
  assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
  const ok = parseYaml('a: &a [x, x, x]\nb: [*a, *a, *a]\nc: [*a, *a]\n');
  assert.equal(items(value(ok, 'b')).length, 3);
});

test('a bomb in one document does not stop the next document from being named, and the cap is for the whole file', () => {
  const docs = parseDocs(
    `a: &a [${'x, '.repeat(988)}x]\nb: [${'*a, '.repeat(9)}*a]\n---\nc: &c [${'x, '.repeat(988)}x]\nd: [${'*c, '.repeat(9)}*c]\n`,
  );
  assert.equal(first(docs).error, undefined);
  assert.match(textValue(docs[1]?.error), /too many aliases/);
});

test('a file whose alias use adds up to 9,999 nodes is read, one use more is a note', () => {
  const body = (n: number) =>
    `a: &a [${Array(100).fill('x').join(', ')}]\nb: [${Array(n).fill('*a').join(', ')}]\n`;
  assert.ok(parseYaml(body(99)));
  unreadable(body(100), /too many aliases/);
});

function planted(t: TestContext, secret: string) {
  const root = tempProject(t);
  put(
    root,
    'docker-compose.yml',
    `x-base: &base\n  image: redis:7\n  environment:\n    TOKEN: ${secret}ANCHOR\nservices:\n  one: *base\n  two: { image: "mongo:7", environment: { TOKEN: ${secret}FLOW } }\n  three:\n    <<: *base\n    command: |\n      echo ${secret}BLOCK\n`,
  );
  put(
    root,
    'k8s/a.yaml',
    `apiVersion: apps/v1\nkind: Deployment\nmetadata: { name: a }\nspec:\n  template:\n    spec:\n      containers:\n        - { name: c, image: nats:2, env: [{ name: T, value: ${secret}KUBE }] }\n        - *nope ${secret}UNKNOWN\n`,
  );
  put(
    root,
    'other/docker-compose.yml',
    `services:\n  a: &a { image: redis:7, environment: { T: ${secret}OPEN\n`,
  );
  return root;
}

test('a secret planted in an anchored value, a flow map or block text never reaches the output or stack.json', (t) => {
  const secret = 'PLANTEDSECRET77';
  const root = planted(t, secret);
  const r = cli(root, 'stack');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /could not read k8s\/a\.yaml: line 9: /);
  assert.match(
    r.out,
    /could not read other\/docker-compose\.yml: line 2: a \{ \} map that does not end on its line/,
  );
  assert.match(r.out, /redis/);
  assert.match(r.out, /mongodb/);
  const all = `${r.out}\n${r.err}\n${readAll(join(root, '.phaseproof'))}`;
  assert.ok(!all.includes(secret), 'the secret reached the output');
  assert.ok(!all.includes('PLANTED'), 'part of the secret reached the output');
  assert.ok(!JSON.stringify(scanStack(root)).includes(secret));
});

test('every reason is fixed words, whatever the file holds', () => {
  const secret = 'SECRETWORD42';
  for (const text of [
    `a: *${secret}\n`,
    `a: &${secret} *x\n`,
    `a: { ${secret}: [1, ${secret}\n`,
    `a: [${secret}: 1]\n`,
    `a: { x: ${secret} }}\n`,
    `a: ${'['.repeat(9)}${secret}\n`,
    `a:\n  <<: ${secret}\n`,
    `a: { ${secret} }\n`,
  ]) {
    assert.throws(
      () => parseYaml(text),
      (e) =>
        e instanceof Unreadable &&
        /^line \d+: [a-z"]/.test(e.message) &&
        !e.message.includes(secret),
      text,
    );
  }
});

test('carriage returns do not change what is read or the line numbers', () => {
  const root = parseYaml('a: &a\r\n  x: 1\r\nb: { y: *a }\r\ncommand: |\r\n  text\r\nd: 1\r\n');
  assert.equal(entry(root, 'd')?.line, 6);
  assert.equal(scalar(value(value(value(root, 'b'), 'y'), 'x')), '1');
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
const REDIS = 'x-r: &r\n  image: redis:7\n';
const SHAPES = {
  'aliases, many uses of one anchor': () => ({
    'docker-compose.yml': fill(`${REDIS}services:\n`, (i) => `  s${i}: *r\n`),
  }),
  'aliases, one flow list of aliases': () => ({
    'docker-compose.yml': fill(`${REDIS}l: [`, () => '*r', ']\n', ', '),
  }),
  'merge keys, many': () => ({
    'docker-compose.yml': fill(
      `${REDIS}services:\n`,
      (i) => `  s${i}:\n    <<: *r\n    command: x\n`,
    ),
  }),
  'merge keys, a list of aliases': () => ({
    'docker-compose.yml': fill(`${REDIS}services:\n  s:\n    <<: [`, () => '*r', ']\n', ', '),
  }),
  'merge key of a map of many keys': () => ({
    'docker-compose.yml':
      fill('x: &big\n', (i) => `  k${i}: v\n`) +
      fill('services:\n', (i) => `  s${i}:\n    <<: *big\n`).slice(0, 20_000),
  }),
  'anchors, many distinct': () => ({
    'docker-compose.yml': fill('services:\n', (i) => `  s${i}: &a${i}\n    image: redis:7\n`),
  }),
  'anchors, one name redefined': () => ({
    'docker-compose.yml': fill('', (i) => `s${i}: &a [x]\n`),
  }),
  'the billion-laughs bomb, in many documents': () => ({
    'docker-compose.yml': fill(
      '',
      () =>
        `a: &a0 [x]\n${Array.from({ length: 10 }, (_, i) => `a${i + 1}: &a${i + 1} [${Array(30).fill(`*a${i}`).join(', ')}]`).join('\n')}\n---\n`,
    ),
  }),
  'flow maps, many on a line each': () => ({
    'docker-compose.yml': fill(
      'services:\n',
      (i) => `  s${i}: { image: redis:7, ports: ["1:2"], environment: { A: b } }\n`,
    ),
  }),
  'flow maps, one entry per line, nested': () => ({
    'docker-compose.yml': fill(
      'services:\n',
      (i) => `  s${i}: { a: { b: { c: [{ d: [[1]] }] } } }\n`,
    ),
  }),
  'flow maps, long lines of entries': () => ({
    'docker-compose.yml': fill(
      'services:\n',
      (n) => `  s${n}: { ${Array.from({ length: 300 }, (_, i) => `k${i}: v${i}`).join(', ')} }\n`,
    ),
  }),
  'flow maps, never closed': () => ({
    'docker-compose.yml': fill('services:\n', (i) => `  s${i}: { a: [1, 2\n`),
  }),
  'flow maps, depth past the cap': () => ({
    'docker-compose.yml': fill(
      'services:\n',
      (i) => `  s${i}: ${'{a: '.repeat(40)}1${'}'.repeat(40)}\n`,
    ),
  }),
  'flow collections, a line of openers': () => ({
    'docker-compose.yml': `a: ${'['.repeat(4000)}\n`.repeat(240),
  }),
  'block text, one long body': () => ({
    'docker-compose.yml': fill(
      'services:\n  a:\n    command: |\n',
      (i) => `      line ${i}: { x\n`,
    ),
  }),
  'block text, many short ones': () => ({
    'docker-compose.yml': fill('services:\n', (i) => `  s${i}:\n    command: |\n      x\n`),
  }),
  'openapi with flow maps': () => ({
    'api.yaml': fill(
      'openapi: 3.0.0\ninfo:\n  title: T\npaths:\n',
      (i) =>
        `  /p${i}:\n    get:\n      parameters:\n        - { name: id, in: path, schema: { type: string } }\n`,
    ),
  }),
};

test('every new YAML shape, handed a file near 1 MB, finishes a whole `phaseproof stack` in under 5 seconds', (t) => {
  const times: [string, number][] = [['', 0]];
  for (const [name, make] of Object.entries(SHAPES)) {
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
  console.log(`slowest yaml shape: ${slowest(times).join(', ')} ms`);
});

test('the example files are the ones in the repository, so the test above reads the real ones', () => {
  assert.match(readFileSync(join(ROOT, 'examples/orders/docker-compose.yml'), 'utf8'), /&mongo/);
  assert.match(
    readFileSync(join(ROOT, 'examples/orders/openapi/payments.yaml'), 'utf8'),
    /\{ type: string \}/,
  );
});

test("quiet covers only a quiet key's own value: block text deeper under an x- anchor is named, even when merged into a service", () => {
  unreadable(
    'x-app: &app\n  image: >-\n    postgres:16\nservices:\n  db:\n    <<: *app\n',
    /^line 2: block text, which this reader does not read$/,
  );
  unreadable(
    'x-db: &db\n  image: |\n    mongo:7\nservices:\n  m: *db\n',
    /^line 2: block text, which this reader does not read$/,
  );
  unreadable(
    'test:\n  image:\n    repository: |\n      redis\n',
    /^line 3: block text, which this reader does not read$/,
  );
  unreadable(
    'x-svc:\n  build:\n    context: |\n      ./api\n',
    /^line 3: block text, which this reader does not read$/,
  );
  const ok = parseYaml(
    'x-note: |\n  any text\nservices:\n  a:\n    image: redis:7\n    command: |\n      run it\n    entrypoint:\n      - |\n        sh -c x\n    healthcheck:\n      test: >-\n        redis-cli ping\n',
  );
  assert.equal(scalar(value(value(value(ok, 'services'), 'a'), 'image')), 'redis:7');
});

test('an alias to block text is named outside a quiet place, so an anchored value cannot slip into image unseen', () => {
  unreadable(
    'x-image: &i |\n  postgres:16\nservices:\n  db:\n    image: *i\n',
    /^line 5: block text, which this reader does not read$/,
  );
  unreadable(
    'command: &c >-\n  postgres:16\nimage: *c\n',
    /^line 3: block text, which this reader does not read$/,
  );
  unreadable(
    'x-i: &i |\n  redis\nlist: [*i]\n',
    /^line 3: block text, which this reader does not read$/,
  );
  assert.equal(
    field(value(parseYaml('command: &c |\n  run\nentrypoint: *c\n'), 'entrypoint'), 'unread'),
    true,
  );
});
