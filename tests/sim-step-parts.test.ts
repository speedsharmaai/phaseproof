import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tempProject } from './helpers';
import { fill, getPath, pick, cutTo, scrub, type DockerResult, type FaultEntry } from '../src/sim';
import { spansIn } from '../src/sim/scenarios/references';
import { lastLine } from '../src/sim/scenarios/step-fail';
import { rows, jsonLines, endsIn } from '../src/sim/scenarios/messages';
import { runScenario, type StepContext } from '../src/sim/io';
import { exec } from '../src/sim/io/scenarios/context';
import { run, send, called } from '../src/sim/io/scenarios/commands';
import { receive, marks } from '../src/sim/io/scenarios/receive';
import { doorTarget, request } from '../src/sim/io/scenarios/request';
import { rewriteModel } from '../src/sim/io/scenarios/run-model';
import { perform } from '../src/sim/io/scenarios/perform';
import type { Docker } from '../src/sim/io/environment/docker';
import type { Playing } from '../src/sim/io/scenarios/context';
import type { Plan } from '../src/sim/io/scenarios/run-plan';
import type { RunOptions } from '../src/sim/environment/docker-client';
import { setField } from '../src/kernel';
import { benchOf } from './bench';
import { dig, portOf } from './guards';
import { machineWith, manifestOf } from './sim-calls';

test('a reference keeps its type when it is the whole string, and is text inside one', () => {
  const captures = { a: { n: 5, list: [1] } };
  assert.equal(fill('{{a.n}}', captures), 5);
  assert.equal(fill('x{{ a.n }}y{{a.n}}', captures), 'x5y5');
  assert.equal(fill('{{ not one }} {{', captures), '{{ not one }} {{');
  assert.deepEqual(fill({ k: ['{{a.list}}'] }, captures), { k: [[1]] });
  assert.throws(() => fill('{{b}}', captures), /not made/);
  assert.throws(() => fill('{{a.gone}}', captures), /did not keep/);
  assert.deepEqual(spansIn('ab{{c}}d'), [{ start: 2, stop: 7, token: 'c' }]);
});

test('a path is read through own fields only, and a capture writes cents as an amount', () => {
  assert.equal(getPath({ a: { b: 1 } }, 'a.b'), 1);
  assert.equal(getPath({}, 'constructor'), undefined);
  assert.equal(getPath('ab', 'length'), undefined);
  assert.deepEqual(
    { ...pick({ t: 1005, s: 'x' }, { total: { path: 't' }, s: 's', none: 'q' }) },
    { total: '10.05', s: 'x', none: null },
  );
  assert.throws(() => pick({}, undefined), TypeError);
  assert.throws(() => pick({}, { x: null }), TypeError);
});

test('secrets are hidden before a text is cut, and in everything that is written', () => {
  const hide = (text: string) => text.replaceAll('hunter2', '<hidden>');
  assert.equal(cutTo(hide, 'a hunter2 tail', 6), 'a <hid');
  assert.equal(lastLine(hide, 'first\nlast', 20), 'last');
  assert.equal(lastLine(hide, `${'x'.repeat(10)} hunter2`, 14), 'xxxxxxxxxx <hi');
  assert.deepEqual(scrub({ a: 'has hunter2', password: 'p' }, ['hunter2']), {
    a: 'has <redacted>',
    password: '<redacted>',
  });
});

test('what the broker prints: rows, JSON lines and the end of each partition', () => {
  assert.deepEqual(rows('0 4 {"a":1}\nnoise\n1 0'), [
    { p: 0, o: 4, v: '{"a":1}' },
    { p: 1, o: 0, v: undefined },
  ]);
  assert.deepEqual(jsonLines('{"a":1}\n\nbad\n2'), [{ a: 1 }, 2]);
  const of = (output: string) => endsIn({ topic: 't', output, hide: undefined });
  assert.deepEqual(of('HEADER\n0 1 0 [1] 0 7\n1 1 0 [1] 0 0\n'), { 0: 7, 1: 0 });
  assert.deepEqual(of(''), {});
  assert.throws(() => of('0 broken row'), /not in the expected form \(0 broken row\)/);
  assert.throws(() => of('A\nB'), /its description/);
});

const quiet: StepContext['faults'] = {
  play: () => {},
  playing: () => 's',
  apply: () => ({}),
  active: () => [],
  undoAll: () => [],
  log: [],
};

const context = (
  t: TestContext,
  answers: readonly Partial<DockerResult>[],
  extra: Partial<Playing> = {},
) => {
  const calls: { args: readonly string[]; options: RunOptions | undefined }[] = [];
  const root = tempProject(t);
  const run: Docker['run'] = async (args, options) => (
    calls.push({ args: args.slice(args.indexOf('exec')), options }),
    { status: 0, stdout: '', stderr: '', ...answers[Math.min(calls.length, answers.length) - 1] }
  );
  return {
    calls,
    machine: machineWith(root, { run }),
    file: 'f.json',
    door: { web: 1 },
    manifest: manifestOf({ mocks: { pay: { service: 'pay', port: 9 } } }),
    secrets: [],
    dir: root,
    faults: quiet,
    browser: () => Promise.reject(new Error('this scenario has no browser')),
    at: { scenario: 's', label: 'step 1' },
    ...extra,
  };
};

const planFor = (root: string, parts: Pick<Plan, 'project' | 'tag' | 'base'>): Plan => ({
  machine: machineWith(root, {}),
  runId: 'r',
  manifest: manifestOf({}),
  scenarios: [],
  phase: null,
  approval: null,
  isRequired: false,
  env: benchOf().env(root),
  options: { ref: 'head', images: {}, names: [] },
  ...parts,
});

test('a command in a service is refused when it is cut or is not there', async (t) => {
  const command = { service: 'app', argv: ['x', null] };
  const made = context(t, [{ status: 0, stdout: 'o' }]);
  assert.deepEqual(await exec(made, command), { exit: 0, output: 'o', error: '' });
  assert.deepEqual(made.calls[0], {
    args: ['exec', '-T', 'app', 'x', 'null'],
    options: { timeoutMs: 60000, maxBytes: 262144 },
  });
  await assert.rejects(
    exec(context(t, [{ cut: 'timeout' }]), command, { seconds: 2 }),
    /did not finish in 2 seconds/,
  );
  await assert.rejects(
    exec(context(t, [{ cut: 'too-large' }]), command, { max: 2048 }),
    /more than 2 KB/,
  );
  await assert.rejects(exec(context(t, [{ status: 127 }]), command), /x is not in the app image/);
});

test('run, send and called say what was not as expected', async (t) => {
  await assert.rejects(
    run(context(t, [{ status: 3, stderr: 'a\nwhy' }]), { service: 'app', argv: ['x'] }, {}),
    /expected exit code 0, got 3: why/,
  );
  await assert.rejects(run(context(t, [{}]), { service: 'app' }, {}), TypeError);
  await assert.rejects(
    send(
      context(t, [{ status: 1, stderr: 'no broker' }]),
      { service: 'r', topic: 't', message: 'm' },
      {},
    ),
    /could not put the message on t: no broker/,
  );
  const journal = {
    requests: [
      { request: { method: 'POST', url: '/v?q=1', body: '{"a":1}' }, response: { status: 201 } },
    ],
  };
  const step = { api: 'pay', method: 'POST', path: '/v', status: 201, body: { a: 1 }, count: 1 };
  assert.deepEqual(await called(context(t, [{ stdout: JSON.stringify(journal) }]), step, {}), {
    api: 'pay',
    count: 1,
  });
  await assert.rejects(
    called(context(t, [{ stdout: 'null' }]), step, {}),
    /did not return its request journal/,
  );
  await assert.rejects(called(context(t, [{ stdout: '{"requests":{}}' }]), step, {}), TypeError);
});

test('receive counts only what came after the mark of its partition', async (t) => {
  const described = 'H\n0 1 0 [1] 0 3\n';
  const made = context(t, [{ stdout: described }, { stdout: '0 0 {"id":1}\n0 2 {"id":1}\n' }], {
    ends: { 'r/t': { 0: 1 } },
  });
  const step = { service: 'r', topic: 't', within: 1, match: { id: 1 } };
  assert.deepEqual(await receive(made, step, {}), { topic: 't', count: 1, value: { id: 1 } });
  assert.deepEqual(
    await marks(context(t, [{ status: 1, stderr: 'UNKNOWN_TOPIC_OR_PARTITION' }]), step),
    {},
  );
});

test('a request goes only to a plain path on a door port', (t) => {
  const made = context(t, [{}]);
  assert.deepEqual(doorTarget(made, { path: '/a' }, {}), { port: 1, path: '/a' });
  for (const path of ['a', '//a', '/a b', '/a#', 7])
    assert.throws(() => doorTarget(made, { path }, {}), /plain path/);
  assert.throws(() => doorTarget(made, { path: '/a', door: 'none' }, {}), /no door port/);
});

test('a request whose step names no method is a GET', async (t) => {
  const asked: (string | undefined)[] = [];
  const server = createServer((req, res) => (asked.push(req.method), res.end('{}')));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const made = context(t, [{}], {
    door: { web: portOf(server) },
    hide: (text: string) => text,
  });
  await request(made, { path: '/a' }, {});
  assert.deepEqual(asked, ['GET']);
});

test('a build context that is not text is not taken for a folder of the project', (t) => {
  const root = tempProject(t);
  const plan = planFor(root, { project: 'p', tag: 'before', base: 'abc' });
  const tree = join(root, 'tree');
  for (const build of [{ dockerfile: 'Dockerfile' }, { context: [root] }]) {
    assert.throws(
      () => rewriteModel(plan, { supplied: {}, tree }, { services: { app: { build } } }),
      TypeError,
    );
  }
});

test('for the before run, every folder of the project a build reads comes from the base commit', (t) => {
  const root = tempProject(t);
  const plan = planFor(root, { project: 'p', tag: 'after', base: 'b'.repeat(40) });
  const tree = join(root, 'cache/base');
  const kept = {
    image: 'docker-image://alpine',
    site: 'https://example.com/a.git',
    outside: join(root, '../other'),
  };
  const additional_contexts = { shared: join(root, 'libs/shared'), all: root, ...kept };
  const build = { context: join(root, 'app'), additional_contexts };
  const { model } = rewriteModel(plan, { supplied: {}, tree }, { services: { app: { build } } });
  assert.deepEqual(dig(model['services'], 'app', 'build'), {
    context: join(tree, 'app'),
    additional_contexts: { shared: join(tree, 'libs/shared'), all: tree, ...kept },
  });
  const asIs = rewriteModel(plan, { supplied: {}, tree: null }, { services: { app: { build } } });
  assert.deepEqual(dig(asIs.model['services'], 'app', 'build'), build);
});

test('a kind written as a list runs as its name, and any other name is no step', async (t) => {
  const made = context(t, [{ stdout: 'o' }]);
  const step = { kind: ['run'], service: 'app', argv: 'ab' };
  assert.deepEqual(await perform(made, step, {}), { exit: 0, output: 'o' });
  assert.deepEqual(made.calls[0]?.args, ['exec', '-T', 'app', 'a', 'b']);
  assert.throws(() => perform(made, { kind: 'constructor' }, {}), TypeError);
});

test('a fault still on at the end is undone before the record says how it ended', async (t) => {
  const entries: FaultEntry[] = [];
  const faults: StepContext['faults'] = {
    ...quiet,
    apply: () => {
      entries.push({
        id: '1',
        scenario: 's',
        action: 'pause',
        target: 'app',
        startedAt: '',
        endedAt: null,
        endedBy: null,
      });
      return {};
    },
    undoAll: (by) => {
      for (const entry of entries) setField(entry, 'endedBy', entry.endedBy ?? by);
      return [];
    },
    log: entries,
  };
  const made = context(t, [{}], { faults, dir: tempProject(t), secrets: [], door: {} });
  const scenario = {
    steps: [],
    cleanup: [{ kind: 'fault', says: 'S.', service: 'app', action: 'pause' }],
  };
  const played = await runScenario(made, { name: 's', scenario }, () => {});
  assert.deepEqual(played.faults, [
    { action: 'pause', target: 'app', startedAt: '', endedAt: null, endedBy: 'error' },
  ]);
});

test('every cleanup step runs, also after one of them failed', async (t) => {
  const made = context(t, [{ status: 3 }, {}], {
    dir: tempProject(t),
    secrets: [],
    door: {},
  });
  const command = { kind: 'run', says: 'S.', service: 'app', argv: ['x'] };
  const played = await runScenario(
    made,
    { name: 's', scenario: { steps: [], cleanup: [command, command] } },
    () => {},
  );
  assert.deepEqual(
    played.steps.map((step) => [step['label'], step.ok]),
    [
      ['cleanup-1', false],
      ['cleanup-2', true],
    ],
  );
});
