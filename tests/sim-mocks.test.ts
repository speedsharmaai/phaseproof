import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readAll, tempProject } from './helpers';
import {
  REDACTED,
  SpecError,
  parseJournal,
  parseSpec,
  redact,
  stubsFromCalls,
  stubsFromSpec,
} from '../src/sim';
import { writeStubs } from '../src/sim/io';
import { dig, must } from './guards';

const orders = () =>
  readFileSync(new URL('../examples/orders/openapi/payments.yaml', import.meta.url), 'utf8');

test('the orders spec is read, flow maps and quoted keys included', () => {
  const spec = parseSpec(orders().replace(/\n/g, '\r\n'));
  assert.equal(dig(spec, 'openapi'), '3.0.3');
  assert.deepEqual(
    dig(
      spec,
      'paths',
      '/v1/charges',
      'post',
      'responses',
      '201',
      'content',
      'application/json',
      'examples',
      'succeeded',
      'value',
      'amount_cents',
    ),
    1001,
  );
  assert.deepEqual(dig(spec, 'paths', '/v1/charges/{id}', 'get', 'parameters', '0'), {
    name: 'id',
    in: 'path',
    required: true,
    schema: { type: 'string' },
  });
});

test('a JSON spec is read too, and what cannot be read is said in words', () => {
  assert.deepEqual(parseSpec('{"paths":{}}'), { paths: {} });
  assert.throws(() => parseSpec('{"paths":'), SpecError);
  assert.throws(
    () => parseSpec('a: |\n  text\n'),
    /block text, anchors and tags are not read; give the spec as JSON/,
  );
  assert.throws(() => parseSpec('a: {b: 1\n'), /never closed/);
  assert.throws(() => parseSpec(''), /the spec is empty/);
  assert.deepEqual(
    parseSpec("a:\n  - 1\n  - x: true\n    y: 'it''s'\n  - [2, \"z\"]\n# c\nb: ~\n"),
    { a: [1, { x: true, y: "it's" }, [2, 'z']], b: null },
  );
});

test("one stub per operation, with the spec's example as the answer", () => {
  const stubs = stubsFromSpec(parseSpec(orders()));
  assert.deepEqual(
    stubs.map((s) => s.file),
    ['post-v1-charges.json', 'get-v1-charges-id.json'],
  );
  const [post, get] = stubs.map((s) => s.mapping);
  assert.deepEqual(post?.['request'], { method: 'POST', urlPath: '/v1/charges' });
  assert.equal(dig(post, 'response', 'status'), 201);
  assert.equal(dig(post, 'response', 'jsonBody', 'status'), 'succeeded');
  assert.deepEqual(get?.['request'], { method: 'GET', urlPathPattern: '/v1/charges/[^/]+' });
  assert.equal(dig(get, 'response', 'status'), 200);
});

test('stubs from recorded calls keep the shape and drop the credentials', () => {
  const [s] = stubsFromCalls([
    {
      method: 'post',
      path: '/v1/x.y',
      status: 202,
      body: { ok: true },
      headers: { Authorization: 'Bearer abc.def.ghi' },
    },
  ]);
  assert.equal(s?.file, 'post-v1-x-y.json');
  assert.equal(dig(s?.mapping, 'response', 'status'), 202);
  assert.equal(dig(redact(must(s).mapping), 'response', 'headers', 'Authorization'), REDACTED);
});

test('a planted token is nowhere in what is written: headers, secret-looking keys, env names and token-shaped values', (t) => {
  const dir = tempProject(t);
  const token = 'sk_live_PLANTED0123456789';
  const calls = [
    {
      method: 'POST',
      path: '/v1/a',
      body: {
        api_key: token,
        nested: { Password: 'hunter2-PLANTED' },
        note: `Bearer ${token}`,
        keep: 'visible',
        STRIPE_THING: 'envvalue-PLANTED',
      },
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Trace': token,
        'Content-Type': 'application/json',
        Cookie: 'session=PLANTEDCOOKIE',
      },
    },
    { method: 'GET', path: '/v1/b/{id}', body: [{ token: 'abc-PLANTED' }, token] },
  ];
  writeStubs(join(dir, 'mocks/x'), stubsFromCalls(calls), ['stripe_thing']);
  const all = readAll(dir);
  assert.ok(!all.includes('PLANTED'), all);
  assert.match(all, /"keep":"visible"/);
  assert.match(all, /"Content-Type":"application\/json"/);
  assert.ok(all.includes(REDACTED));
});

test('redact leaves numbers, nulls and plain text alone', () => {
  assert.deepEqual(redact({ a: 1, b: null, c: ['x', true] }), { a: 1, b: null, c: ['x', true] });
});

test('a field the manifest names as secret is hidden in any case, and only that field', () => {
  assert.deepEqual(
    redact({ CustomerNote: 'x', nested: [{ customernote: 'y' }], note: 'z' }, ['customerNote']),
    { CustomerNote: REDACTED, nested: [{ customernote: REDACTED }], note: 'z' },
  );
});

test('the journal lists method, url and status, and a bad reply is an error', () => {
  const text = JSON.stringify({
    requests: [
      { request: { method: 'POST', url: '/v1/charges' }, response: { status: 201 } },
      { request: { method: 'GET', url: '/v1/charges/ch_1' }, responseDefinition: { status: 404 } },
    ],
  });
  assert.deepEqual(parseJournal(text), [
    { method: 'POST', url: '/v1/charges', status: 201 },
    { method: 'GET', url: '/v1/charges/ch_1', status: 404 },
  ]);
  assert.deepEqual(parseJournal('{}'), []);
  assert.throws(() => parseJournal('<html>'));
});
