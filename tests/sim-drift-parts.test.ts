import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isList, parsed, tempProject } from './helpers';
import { depthOf, parseBody } from '../src/sim/compare/calls';
import { keptCall, differences, normalise, driftLines, DockerError } from '../src/sim';
import { keepCalls, dockerIdentity } from '../src/sim/io';
import { field, textValue } from '../src/kernel';
import type { Rule } from '../src/sim/compare/calls';
import type { Docker } from '../src/sim/io/environment/docker';
import { checked, dig, isNumber, listOfKind } from './guards';
import { dockerWith, machineWith, manifestOf } from './sim-calls';

test('depth is counted outside strings, and a body too deep or not JSON is not kept', () => {
  assert.equal(depthOf('{"a":["{[", {"b":1}]}'), 3);
  assert.equal(depthOf('"\\"{{{'), 0);
  assert.equal(checked(parseBody('[1]'), listOfKind(isNumber))[0], 1);
  assert.equal(parseBody('['.repeat(70) + ']'.repeat(70)), null);
  assert.equal(parseBody(`"${'a'.repeat(65 * 1024)}"`), null);
  for (const bad of ['', 'x', 7, null]) assert.equal(parseBody(bad), null);
});

test('a call is kept without its query, headers or addresses', () => {
  const entry = {
    request: {
      loggedDate: 4,
      method: 'GET',
      url: '/a?token=1',
      headers: { authorization: 'x' },
      body: '{"n":1}',
    },
    response: { status: 200, fault: 'RESET' },
  };
  assert.deepEqual(keptCall(entry), {
    at: 4,
    method: 'GET',
    path: '/a',
    status: 200,
    fault: 'RESET',
    request: { n: 1 },
    response: null,
  });
  assert.throws(() => keptCall(null), TypeError);
});

test('noise rules apply at the top level of an answer, and a sorted list is compared by its key', () => {
  const rules = new Map<string, Rule>([
    ['id', { rule: 'ignore' }],
    ['list', { rule: 'sort', by: 'k' }],
  ]);
  const mock = { status: 200, response: { id: 1, list: [{ k: 2 }, { k: 1 }], in: { id: 1 } } };
  const real = {
    status: 201,
    response: { id: 2, list: [{ k: 1 }, { k: 2 }], in: { id: 2 }, more: true },
  };
  assert.deepEqual(differences(mock, real, rules), [
    'status mock 200, real 201',
    'in.id: mock 1, real 2',
    'more is only in the real API',
  ]);
  assert.equal(normalise('0123456789abcdef', { rule: 'any-id' }), '<id>');
});

test('calls are paired by method, path with ids left out, and turn', () => {
  const call = (path: string) => ({ method: 'get', path, status: 200, response: {} });
  const lines = driftLines(
    {
      scenario: 's',
      api: 'pay',
      sealed: [call('/a/0123456789abcdef01234567'), call('/b')],
      online: [call('/a/abcdefabcdefabcdefabcdef')],
    },
    [],
  );
  assert.deepEqual(
    lines.map((line) => line.same),
    [true, false],
  );
  assert.match(
    textValue(lines[1]?.text),
    /s {2}pay {2}GET \/b: differs: the sealed run made this call/,
  );
  assert.throws(
    () => driftLines({ scenario: 's', api: 'pay', sealed: {}, online: [] }, []),
    TypeError,
  );
});

test('what each mock answered is kept in the order it was asked, with secrets hidden', (t) => {
  const root = tempProject(t);
  const journal = {
    requests: [
      { request: { loggedDate: 2, url: '/two' } },
      { request: { loggedDate: 1, url: '/hunter22' } },
    ],
  };
  const answers = [
    { status: 0, stdout: JSON.stringify(journal), stderr: '' },
    { status: 0, stdout: 'nonsense', stderr: '' },
  ] as const;
  const sync: Docker['sync'] = (args) => answers[args.includes('a') ? 0 : 1];
  const keeping = {
    machine: machineWith(root, { sync }),
    manifest: manifestOf({
      mocks: { pay: { service: 'a', port: 1 }, mail: { service: 'b', port: 1 } },
    }),
    file: 'f',
    dir: join(root, 'run'),
    secrets: ['hunter22'],
  };
  const kept = keepCalls(keeping, 's');
  assert.equal(dig(kept['pay'], 'n'), 2);
  assert.deepEqual(kept['mail'], { error: 'the mock did not return its request journal' });
  assert.deepEqual(
    parsed(readFileSync(join(root, 'run/s/calls-pay.json'), 'utf8'), isList).map((call) =>
      field(call, 'path'),
    ),
    ['/<redacted>', '/two'],
  );
});

test('a docker call that fails to run stops the run and is not recorded as an unreadable journal', (t) => {
  const root = tempProject(t);
  const sync = () => {
    throw new DockerError('gone');
  };
  const keeping = {
    machine: machineWith(root, { sync }),
    manifest: manifestOf({ mocks: { pay: { service: 'a', port: 1 } } }),
    file: 'f',
    dir: join(root, 'run'),
    secrets: [],
  };
  assert.throws(() => keepCalls(keeping, 's'), DockerError);
});

test('the identity of docker is empty without the program, and each answer it cannot give is null', () => {
  const none = dockerWith({
    program: () => {
      throw new DockerError('no');
    },
  });
  assert.deepEqual(dockerIdentity(none), { path: null, endpoint: null, daemonId: null });
  const half = dockerWith({
    program: () => '/d',
    sync: (args) => {
      if (args[0] === 'info') throw new Error('down');
      return { status: 1, stdout: '', stderr: '' };
    },
  });
  assert.equal(dockerIdentity(half).daemonId, null);
  assert.equal(dockerIdentity(half).path, '/d');
});
