import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { docPages, gitProject, isList, parsed, put, readAll, tempProject } from './helpers';
import { scenario, simRig, type Rig } from './sim-run-fake';
import { decide } from './gate-calls';
import { ONLINE_ONLY, ownerAction } from '../src/gate';
import { ownerWord } from '../src/gate';
import { main } from '../src/cli/io/main';
import { benchOf } from './bench';
import { keepCalls, manifestOf } from './sim-calls';
import { WARNING } from '../src/sim';
import { composeFile, markInterrupted } from '../src/sim/io';
import { addressesFrom } from '../src/sim';
import { onlineModel } from '../src/sim';
import { onlineSetup } from '../src/sim/io';
import { differences } from '../src/sim';
import { simDrift } from '../src/sim/io';
import { driftLines } from '../src/sim';
import { parseRunArgs } from '../src/sim';
import { runOnce } from '../src/sim/io';
import { field, isRecord, setField, textValue } from '../src/kernel';
import type { Rule } from '../src/sim/compare/calls';
import type { DockerResult } from '../src/sim';
import type { NoiseRule } from '../src/sim/environment/manifest-types';
import { dig, reasonOf } from './guards';

const bash = (root: string, command: string) =>
  decide({ root, toolName: 'Bash', toolInput: { command } });
const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const MOCKS = { payments: { service: 'app', port: 8080, env: { app: 'PAYMENTS_URL' } } };
const ENV = { PAYMENTS_URL: 'http://host.docker.internal:4999' };
const SECRETS = [
  'sk_live_PLANTED1234567890',
  'planted-key-9999',
  'planted-cookie',
  'planted-set-cookie',
  'planted-query-777',
  'planted-env-secret',
  'planted-body-token',
];

// A WireMock journal entry as 3.13 returns it, with the secrets a real vendor call would carry.
const entry = ({
  method = 'POST',
  url = '/v1/charges',
  at = 0,
  status = 201,
  request = { order_id: 'o1', amount_cents: 5 },
  body,
  fault,
}: {
  method?: string;
  url?: string;
  at?: number;
  status?: number;
  request?: object;
  body?: unknown;
  fault?: string;
}) => ({
  request: {
    method,
    url: `${url}?api_key=planted-query-777`,
    loggedDate: at,
    headers: {
      Authorization: 'Bearer sk_live_PLANTED1234567890',
      'x-api-key': 'planted-key-9999',
      Cookie: 'session=planted-cookie',
    },
    body: JSON.stringify(request),
  },
  response: {
    status,
    headers: { 'Set-Cookie': 'planted-set-cookie' },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    ...(fault ? { fault } : {}),
  },
});
const CHARGE = {
  id: 'ch_1',
  order_id: 'o1',
  amount_cents: 1001,
  currency: 'USD',
  status: 'succeeded',
  token: 'planted-body-token',
};

const linesOf = (
  scenario: string,
  api: string,
  sealed: unknown,
  online: unknown,
  noise: readonly NoiseRule[],
) => driftLines({ scenario, api, sealed, online }, noise);

// A bench that answers what handle() answers and hands every other command to the rig's fake.
const over = (rig: Rig, handle: (args: readonly string[]) => DockerResult | null) =>
  benchOf((args) => handle(args) ?? rig.fn(args));

type Journal = { now: readonly unknown[] };

const journals = (journal: Journal) =>
  benchOf((args) => (args.includes('exec') ? ok(JSON.stringify({ requests: journal.now })) : ok()));

// A project with a manifest, and a recorded run per call of record(): what keepCalls kept, hashed into a record the way runOnce writes it.
type Recorded = {
  readonly online?: boolean;
  readonly at: string;
  readonly scenarios: Readonly<Record<string, readonly unknown[]>>;
  readonly sealed?: boolean;
  readonly commit?: string;
  readonly simHash?: string;
};

function drifting(t: TestContext) {
  const root = tempProject(t);
  put(
    root,
    'sim/sim.json',
    JSON.stringify({
      version: 1,
      name: 'orders',
      services: { app: { health: 'healthcheck' } },
      door: { app: 3000 },
      mocks: MOCKS,
      noise: [],
    }),
  );
  const journal: Journal = { now: [] };
  const bench = journals(journal);
  const record = (
    run: string,
    { online = false, at, scenarios, sealed = true, commit = 'c1', simHash = 'h1' }: Recorded,
  ) => {
    const dir = join(root, '.phaseproof/cache/sim', run);
    const kept = Object.entries(scenarios).map(([name, entries]) => {
      setField(journal, 'now', entries);
      return {
        name,
        ok: true,
        steps: [],
        calls: keepCalls(
          {
            bench,
            root,
            manifest: { mocks: MOCKS },
            file: 'f.json',
            dir,
            secrets: ['planted-env-secret'],
          },
          name,
        ),
      };
    });
    put(
      root,
      `.phaseproof/runs/sim/${run}.json`,
      JSON.stringify({
        run,
        at,
        commit,
        sim: { after: simHash },
        ...(online ? { online: { addresses: ENV } } : {}),
        seal: { end: { sealed } },
        scenarios: kept,
      }),
    );
  };
  return {
    root,
    record,
    drift: () => {
      const lines: string[] = [];
      simDrift(root, [], (l) => lines.push(l));
      return lines;
    },
  };
}

test('the stand-in that answers amount where the mock answers amount_cents is the one difference, and every other call is same', (t) => {
  const d = drifting(t);
  d.record('s1', {
    at: '2026-12-13T10:00:00Z',
    scenarios: {
      'order-placed': [
        entry({ at: 1, body: CHARGE }),
        entry({
          method: 'GET',
          url: '/v1/charges/ch_8f14e45f-ceea-467a-9575-0e1a6f4e3b11',
          at: 2,
          status: 404,
          body: { error: 'no such charge' },
        }),
      ],
    },
  });
  const { amount_cents: cents, ...rest } = CHARGE;
  d.record('o1', {
    online: true,
    at: '2026-12-13T11:00:00Z',
    scenarios: {
      'order-placed': [
        entry({ at: 1, body: { ...rest, amount: cents } }),
        entry({
          method: 'GET',
          url: '/v1/charges/ch_11111111-2222-4333-8444-555555555555',
          at: 2,
          status: 404,
          body: { error: 'no such charge' },
        }),
      ],
    },
  });
  const lines = d.drift().filter((l) => l.startsWith('  '));
  assert.equal(lines.length, 2);
  assert.match(
    textValue(lines[0]),
    /^ {2}order-placed {2}payments {2}POST \/v1\/charges: differs: amount_cents is only in the mock; amount is only in the real API$/,
  );
  assert.match(
    textValue(lines[1]),
    /GET \/v1\/charges\/ch_<id>: same$/,
    'ids in a path are left out when pairing',
  );
  assert.match(textValue(d.drift().at(-1)), /^2 calls compared, 1 differ\. Nothing was changed/);
});

test('status, value, fault and unpaired differences are each named, and the noise rules apply by scenario and field', () => {
  const [mock, real] = [
    { status: 201, response: { id: 'a', n: 1, list: [2, 1] } },
    { status: 200, response: { id: 'b', n: 2, list: [1, 2] } },
  ];
  assert.deepEqual(differences(mock, real, new Map()), [
    'status mock 201, real 200',
    'id: mock "a", real "b"',
    'n: mock 1, real 2',
    'list.0: mock 2, real 1',
    'list.1: mock 1, real 2',
  ]);
  const rules = new Map<string, Rule>([
    ['id', { rule: 'ignore' }],
    ['list', { rule: 'sort' }],
    ['n', { rule: 'any-id' }],
  ]);
  assert.deepEqual(differences({ ...mock, status: 200 }, real, rules), ['n: mock 1, real 2']);
  assert.deepEqual(
    differences(
      { status: 200, response: { a: '8f14e45f-ceea-467a-9575-0e1a6f4e3b11' } },
      { status: 200, response: { a: '11111111-2222-4333-8444-555555555555' } },
      new Map<string, Rule>([['a', { rule: 'any-id' }]]),
    ),
    [],
  );
  assert.match(
    textValue(
      differences(
        { status: 201, response: null },
        { status: 200, fault: 'CONNECTION_RESET_BY_PEER', response: null },
        new Map(),
      )[0],
    ),
    /real CONNECTION_RESET_BY_PEER/,
  );
  const lines = linesOf(
    's',
    'payments',
    [{ method: 'POST', path: '/a', status: 200, response: null }],
    [{ method: 'POST', path: '/b', status: 200, response: null }],
    [],
  );
  assert.deepEqual(
    lines.map((l) => l.text.split(': ').slice(1).join(': ')),
    [
      'differs: the sealed run made this call and the online run did not',
      'differs: the online run made this call and the sealed run did not',
    ],
  );
});

test('drift uses the last sealed run and the last online run, says which scenarios it could not compare, and refuses when one is missing', (t) => {
  const d = drifting(t);
  assert.throws(() => d.drift(), /no sealed run with a mocked API is recorded/);
  d.record('old', { at: '2026-12-01T00:00:00Z', scenarios: { a: [entry({ body: CHARGE })] } });
  d.record('new', {
    at: '2026-12-02T00:00:00Z',
    scenarios: { a: [entry({ body: CHARGE })], b: [entry({ body: CHARGE })] },
  });
  d.record('open', {
    at: '2026-12-03T00:00:00Z',
    sealed: false,
    scenarios: { a: [entry({ body: { ...CHARGE, x: 1 } })] },
  });
  assert.throws(
    () => d.drift(),
    /no online run is recorded. The owner types phaseproof sim run --online/,
  );
  d.record('on', {
    online: true,
    at: '2026-12-04T00:00:00Z',
    scenarios: { a: [entry({ body: CHARGE })], c: [entry({ body: CHARGE })] },
  });
  const lines = d.drift();
  assert.match(textValue(lines[0]), /sealed run new against online run on/);
  assert.deepEqual(
    lines.filter((l) => /POST/.test(l)).map((l) => l.trim().split(' ')[0]),
    ['a'],
  );
  assert.match(lines.join('\n'), /not compared \(the last sealed run did not run them\): c/);
  assert.throws(() => simDrift(d.root, ['--x'], () => {}), /usage: phaseproof sim drift/);
});

test('what a mock answered is checked against its hash, so an edited file is refused', (t) => {
  const d = drifting(t);
  d.record('s', { at: '2026-12-01T00:00:00Z', scenarios: { a: [entry({ body: CHARGE })] } });
  d.record('o', {
    online: true,
    at: '2026-12-02T00:00:00Z',
    scenarios: { a: [entry({ body: CHARGE })] },
  });
  const file = join(d.root, '.phaseproof/cache/sim/o/a/calls-payments.json');
  writeFileSync(file, readFileSync(file, 'utf8').replace('1001', '9'));
  assert.throws(() => d.drift(), /does not match the hash in the record of run o/);
  writeFileSync(file, '');
  assert.throws(() => d.drift(), /does not match the hash/);
});

test('a key planted in a header, a cookie, the query, the environment or a body reaches no file: not the cache, not the record, not the drift output', (t) => {
  const d = drifting(t);
  d.record('s', { at: '2026-12-01T00:00:00Z', scenarios: { a: [entry({ body: CHARGE })] } });
  d.record('o', {
    online: true,
    at: '2026-12-02T00:00:00Z',
    scenarios: { a: [entry({ body: { ...CHARGE, note: 'planted-env-secret' } })] },
  });
  const lines = d.drift().join('\n');
  const files = readAll(d.root);
  for (const secret of SECRETS) {
    assert.ok(!files.includes(secret), `${secret} is in a file`);
    assert.ok(!lines.includes(secret), `${secret} is in the output`);
  }
  assert.match(files, /"path":"\/v1\/charges"/, 'the calls themselves were kept');
});

test('a journal that is not JSON is recorded as unreadable, and big or deeply nested bodies are skipped, quickly', (t) => {
  const root = tempProject(t);
  const ctx = {
    bench: benchOf(() => ok('not json')),
    root,
    manifest: { mocks: MOCKS },
    file: 'f.json',
    dir: join(root, 'cache'),
    secrets: [],
  };
  assert.deepEqual(keepCalls(ctx, 's'), {
    payments: { error: 'the mock did not return its request journal' },
  });
  const big = benchOf(() =>
    ok(
      JSON.stringify({
        requests: [
          entry({ body: { v: 'x'.repeat(1024 * 1024) } }),
          entry({ body: `${'{"a":'.repeat(1000)}1${'}'.repeat(1000)}` }),
        ],
      }),
    ),
  );
  const started = Date.now();
  const kept = keepCalls({ ...ctx, bench: big }, 's');
  assert.equal(dig(kept['payments'], 'n'), 2);
  assert.ok(Date.now() - started < 5000);
  const calls = parsed(readFileSync(join(ctx.dir, 's', 'calls-payments.json'), 'utf8'), isList);
  assert.equal(field(calls[0], 'response'), null, 'a body over 64 KB is not kept');
  assert.ok(differences(calls[1], calls[1], new Map()).length === 0);
});

test('the addresses come from the variable the app reads, and an unset, odd or key-carrying one is refused in words', () => {
  const manifest = manifestOf({ mocks: MOCKS });
  assert.deepEqual(addressesFrom(manifest, { PAYMENTS_URL: 'https://sandbox.example.com/v1/' }), {
    payments: 'https://sandbox.example.com/v1',
  });
  assert.throws(
    () => addressesFrom(manifest, {}),
    /PAYMENTS_URL is not set to an address in your environment/,
  );
  assert.throws(() => addressesFrom(manifest, { PAYMENTS_URL: 'ftp://x' }), /http or https/);
  for (const bad of ['https://user:pw@x.test', 'https://x.test/?api_key=1', 'https://x.test/#a'])
    assert.throws(
      () => addressesFrom(manifest, { PAYMENTS_URL: bad }),
      /no user name, password, query or fragment/,
      bad,
    );
  assert.throws(() => addressesFrom(manifestOf({ mocks: {} }), ENV), /nothing to run online/);
  assert.throws(
    () => addressesFrom(manifestOf({ mocks: { payments: { service: 'app', port: 1 } } }), ENV),
    /reads the payments address from no variable/,
  );
});

test('with the network on the model loses the internal flag, and each mock stops serving stubs and passes calls on to the real address', () => {
  const model = {
    networks: { sealed: { internal: true }, front: {} },
    services: { app: { volumes: ['x'] }, redis: {} },
  };
  const manifest = manifestOf({ mocks: MOCKS });
  const online = {
    ...model,
    ...onlineModel(model, { payments: 'https://sandbox.example.com' }, manifest),
  };
  assert.deepEqual(online.networks, { sealed: {}, front: {} });
  assert.deepEqual(
    [dig(online.services, 'app', 'volumes'), dig(online.services, 'app', 'command')],
    [undefined, ['--proxy-all', 'https://sandbox.example.com']],
  );
  assert.deepEqual(dig(online.services, 'redis'), {});
});

test('--online prints the addresses and the sentence, waits for the owner to type yes, and starts nothing on any other answer or without a terminal', async (t) => {
  const root = tempProject(t);
  put(
    root,
    'sim/sim.json',
    JSON.stringify({
      version: 1,
      name: 'x',
      services: { app: { health: 'healthcheck' } },
      door: { app: 3000 },
      mocks: MOCKS,
    }),
  );
  const lines: string[] = [];
  const io = { terminal: () => true, env: ENV, confirm: async () => (lines.push('asked'), false) };
  await assert.rejects(
    () => onlineSetup(root, (l) => lines.push(l), io),
    /not confirmed, nothing was started/,
  );
  assert.match(lines.join('\n'), /payments {2}http:\/\/host\.docker\.internal:4999/);
  assert.ok(lines.join('\n').includes(`${WARNING}.`), 'the sentence is printed');
  assert.ok(
    lines.indexOf('asked') > lines.findIndex((l) => l.includes(WARNING)),
    'it asks after it has said',
  );
  await assert.rejects(
    () => onlineSetup(root, () => {}, { ...io, terminal: () => false }),
    /needs a terminal/,
  );
  const setup = await onlineSetup(root, () => {}, { ...io, confirm: async () => true });
  assert.deepEqual(setup.addresses, { payments: 'http://host.docker.internal:4999' });
});

test('an online run is recorded as not sealed and never proof, with the addresses it called, no rendered file left, and its mock calls kept', async (t) => {
  const rig = await simRig(t, {
    scenarios: { a: scenario([{ kind: 'request', says: 'Ask.', method: 'GET', path: '/health' }]) },
    manifest: { mocks: MOCKS },
  });
  const journal = ok(JSON.stringify({ requests: [entry({ body: CHARGE })] }));
  const bench = over(rig, (args) =>
    args.includes('exec') && args.includes('curl') ? journal : null,
  );
  const lines: string[] = [];
  const setup = await onlineSetup(rig.root, (l) => lines.push(l), {
    terminal: () => true,
    env: ENV,
    confirm: async () => true,
  });
  const { record } = await runOnce(
    bench.env(rig.root),
    { ref: 'head', images: {}, names: [], online: setup },
    (l) => lines.push(l),
  );
  assert.deepEqual(
    [record.role, record.counts, record.seal.end.sealed, record.online?.addresses],
    ['online', false, false, { payments: 'http://host.docker.internal:4999' }],
  );
  assert.match(record.why.join(), /network on: it is not sealed, so it is never proof/);
  assert.equal(dig(record.scenarios[0], 'calls', 'payments', 'n'), 1);
  assert.equal(
    existsSync(join(rig.root, '.phaseproof/cache/phase-01-sim.compose.json')),
    false,
    'the rendered file, which holds resolved environment values, is removed',
  );
  assert.deepEqual(dig(rig.models.at(-1)?.['services'], 'app', 'command'), [
    '--proxy-all',
    'http://host.docker.internal:4999',
  ]);
  assert.ok(!readAll(rig.root).includes('sk_live_PLANTED'));
});

test('sim run --online and sim up --online are owner-only: refused from the agent shell when typed the plain way, and by the command itself without a real terminal', (t) => {
  assert.deepEqual(
    ONLINE_ONLY.map((e) => `${e.action} ${e.sub} ${e.flag}`),
    ['sim run --online', 'sim up --online'],
  );
  const root = gitProject(t);
  for (const command of [
    'node /p/scripts/phaseproof.mjs sim run --online',
    'node /p/scripts/phaseproof.mjs sim up --online',
    'phaseproof sim run --online order-placed',
    'npx phaseproof sim run --online',
    'bash -c "phaseproof sim run --online"',
    'echo sim | xargs node /p/scripts/phaseproof.mjs run --online',
    `phaseproof sim run ${' '.repeat(70000)} --online`,
  ]) {
    const d = bash(root, command);
    assert.equal(d.allow, false, command.slice(0, 80));
    assert.match(
      reasonOf(d),
      /belongs to the owner: it sends real requests with real keys.*in their own terminal/,
    );
  }
  for (const command of [
    'node /p/scripts/phaseproof.mjs sim run order-placed',
    'phaseproof sim up',
    'phaseproof sim drift',
    'phaseproof sim status',
    'grep -- "--online" README.md',
    'git commit -m "phaseproof sim run --online is owner only"',
  ])
    assert.equal(bash(root, command).allow, true, command);
  assert.equal(
    ownerAction('node /p/scripts/phaseproof.mjs sim run order-placed --online'),
    'sim run --online',
  );
  assert.equal(ownerWord('phaseproof sim up --online'), '--online');
  const err: string[] = [];
  for (const argv of [
    ['sim', 'run', '--online'],
    ['sim', 'up', '--online'],
  ])
    assert.equal(
      main(argv, {
        root,
        engine: benchOf().engine,
        out: () => {},
        err: (s) => err.push(s),
        terminal: () => false,
      }),
      1,
      argv.join(' '),
    );
  assert.match(textValue(err[0]), /sim run --online belongs to the owner and needs a terminal/);
  const lied: string[] = [];
  assert.equal(
    main(['sim', 'run', '--online'], {
      root,
      engine: benchOf().engine,
      out: () => {},
      err: (s) => lied.push(s),
      terminal: () => true,
      env: ENV,
      confirm: async () => true,
    }),
    1,
    'an io argument cannot stand in for the terminal, the environment or the prompt',
  );
  assert.match(textValue(lied[0]), /needs a terminal/);
});

test('--online refuses when the address is not in the environment, and goes with neither --ref base nor compare', async (t) => {
  const rig = await simRig(t, { manifest: { mocks: MOCKS } });
  await assert.rejects(
    () =>
      onlineSetup(rig.root, () => {}, { terminal: () => true, env: {}, confirm: async () => true }),
    /PAYMENTS_URL is not set to an address/,
  );
  assert.throws(
    () => parseRunArgs(['--ref', 'base', '--online']),
    /--online runs the code as it is/,
  );
  assert.match(
    (await rig.bench.cliAsync(rig.root, 'sim', 'compare', '--online')).err,
    /--online runs the code as it is/,
  );
});

test("README, PRIVACY.md, the changelog and the skill tell users an online run is the owner's, sends real requests, and is never proof", () => {
  const read = (rel: string) =>
    readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
  for (const file of ['docs/guide/simulate-a-system.md', 'PRIVACY.md'])
    assert.match(read(file), /--online[\s\S]{0,900}(real requests|real keys)/i, file);
  assert.match(read('PRIVACY.md'), /unless the owner types/i);
  assert.match(read('CHANGELOG.md'), /^# Changelog\n\n## 1\.0\.5 /);
  assert.match(read('skills/simulate/SKILL.md'), /never runs? (it )?online|never run `?--online/i);
});

const online = async (rig: Rig) =>
  onlineSetup(rig.root, () => {}, { terminal: () => true, env: ENV, confirm: async () => true });
const compose = (rig: Rig) => composeFile(rig.root);

test('the online compose model, which holds resolved keys, is created 0600 from its first byte and is gone after a pass, a failed up, an interrupt and sim down', async (t) => {
  const rig = await simRig(t, { manifest: { mocks: MOCKS } });
  const modes: number[] = [];
  const bench = over(rig, (args) => {
    if (args.includes('create')) {
      modes.push(statSync(compose(rig)).mode & 0o777);
      assert.match(
        textValue(
          dig(
            parsed(
              readFileSync(join(rig.root, '.phaseproof/runs/phase-01-sim.json'), 'utf8'),
              isRecord,
            ),
            'run',
          ),
        ),
        /^phase-01-(online|after)-/,
        "a record with this run's id exists before anything is built",
      );
    }
    return null;
  });
  await runOnce(
    bench.env(rig.root),
    { ref: 'head', images: {}, names: [], online: await online(rig) },
    () => {},
  );
  const POSIX_MODES = process.platform !== 'win32';
  if (POSIX_MODES)
    assert.deepEqual(
      modes,
      [0o600],
      'not readable by anyone else when docker compose first reads it',
    );
  await runOnce(bench.env(rig.root), { ref: 'head', images: {}, names: [] }, () => {});
  if (POSIX_MODES) assert.deepEqual(modes, [0o600, 0o600], 'a sealed run writes it 0600 too');
  assert.equal(existsSync(compose(rig)), false);
  setField(rig, 'failOn', /create/);
  const setup = await online(rig);
  await assert.rejects(
    () =>
      runOnce(bench.env(rig.root), { ref: 'head', images: {}, names: [], online: setup }, () => {}),
    /could not create the simulation/,
  );
  assert.equal(existsSync(compose(rig)), false, 'a failed up leaves no file');
  setField(rig, 'failOn', null);
  put(rig.root, '.phaseproof/cache/phase-01-sim.compose.json', '{}');
  assert.equal((await rig.bench.cliAsync(rig.root, 'sim', 'down')).code, 0);
  assert.equal(existsSync(compose(rig)), false, 'sim down removes it');
});

for (const [signal, expected] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
] as const)
  test(`${signal} (closing the terminal sends SIGHUP) stops an online run the same way: compose model removed at once, exit ${expected}, status says interrupted`, async (t) => {
    const rig = await simRig(t, {
      scenarios: {
        a: scenario([{ kind: 'request', says: 'Ask.', method: 'GET', path: '/health' }]),
      },
      manifest: { mocks: MOCKS },
    });
    const exit = t.mock.method(process, 'exit', () => {});
    const leftBehind: boolean[] = [];
    setField(rig, 'mutate', () => {
      if (exit.mock.callCount()) return;
      process.emit(signal, signal);
      leftBehind.push(existsSync(compose(rig)));
    });
    await runOnce(
      rig.bench.env(rig.root),
      { ref: 'head', images: {}, names: [], online: await online(rig) },
      () => {},
    );
    assert.equal(exit.mock.calls[0]?.arguments[0], expected);
    assert.equal(leftBehind.at(-1), false);
    assert.match(
      (await rig.bench.cliAsync(rig.root, 'sim', 'status')).out,
      /last run: interrupted at \d{4}-/,
    );
  });

test('drift on a journal of tens of thousands of calls stays linear, and its output is one line per call', () => {
  const calls = (n: number, extra: object) =>
    Array.from({ length: n }, (_, i) => ({
      method: 'POST',
      path: i % 2 ? '/v1/charges' : `/v1/charges/ch_${String(i).padStart(24, '0')}`,
      status: 201,
      response: { id: i, ...extra },
    }));
  const started = Date.now();
  const lines = linesOf('s', 'payments', calls(40000, {}), calls(40000, { amount: 1 }), []);
  assert.equal(lines.length, 40000);
  assert.ok(lines.every((l) => !l.same));
  assert.ok(Date.now() - started < 5000, `${Date.now() - started} ms`);
});

test('keeping a journal of about 1 MB is quick, and a noise rule applies only to its own API and its top-level field', (t) => {
  const root = tempProject(t);
  const bench = benchOf(() =>
    ok(
      JSON.stringify({
        requests: Array.from({ length: 4000 }, (_, i) =>
          entry({ at: i, body: { id: i, note: 'x'.repeat(120) } }),
        ),
      }),
    ),
  );
  const started = Date.now();
  const kept = keepCalls(
    { bench, root, manifest: { mocks: MOCKS }, file: 'f.json', dir: join(root, 'c'), secrets: [] },
    's',
  );
  assert.equal(dig(kept['payments'], 'n'), 4000);
  assert.ok(Date.now() - started < 5000);
  const call = (response: object) => [{ method: 'GET', path: '/x', status: 200, response }];
  const rule = (capture: string, field: string): NoiseRule[] => [
    { scenario: 's', capture, field, rule: 'ignore' },
  ];
  const text = (noise: readonly NoiseRule[]) =>
    textValue(
      linesOf(
        's',
        'payments',
        call({ a: 1, inner: { a: 1 } }),
        call({ a: 2, inner: { a: 2 } }),
        noise,
      )[0]?.text,
    );
  assert.match(
    text(rule('payments', 'a')),
    /inner\.a: mock 1, real 2/,
    'the top-level field is ignored, the same name deeper is not',
  );
  assert.match(
    text(rule('shipping', 'a')),
    /; a: mock 1, real 2|differs: a: mock 1/,
    "another API's rule does not apply",
  );
});

test('drift says when the two runs are not of the same code', (t) => {
  const d = drifting(t);
  d.record('s', {
    at: '2026-12-01T00:00:00Z',
    commit: 'aaaaaaaaaaaaaaaa',
    scenarios: { a: [entry({ body: CHARGE })] },
  });
  d.record('o', {
    online: true,
    at: '2026-12-02T00:00:00Z',
    commit: 'bbbbbbbbbbbbbbbb',
    scenarios: { a: [entry({ body: CHARGE })] },
  });
  assert.match(
    textValue(d.drift()[1]),
    /^note: the two runs are not of the same code: the sealed run was at commit aaaaaaaaaaaa .* the online run at commit bbbbbbbbbbbb/,
  );
  const same = drifting(t);
  same.record('s', { at: '2026-12-01T00:00:00Z', scenarios: { a: [entry({ body: CHARGE })] } });
  same.record('o', {
    online: true,
    at: '2026-12-02T00:00:00Z',
    scenarios: { a: [entry({ body: CHARGE })] },
  });
  assert.doesNotMatch(same.drift().join('\n'), /not of the same code/);
});

test('the refusal names the --online command that was typed, and no doc claims more than the rules do', (t) => {
  const root = gitProject(t);
  assert.match(
    reasonOf(bash(root, 'phaseproof sim up --online')),
    /sim up --online belongs to the owner.*phaseproof sim up --online/,
  );
  assert.match(
    reasonOf(bash(root, 'node /p/scripts/phaseproof.mjs sim run --online')),
    /phaseproof sim run --online/,
  );
  const read = (rel: string) =>
    readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
  for (const file of [
    'README.md',
    ...docPages(),
    'PRIVACY.md',
    'CHANGELOG.md',
    'docs/decisions/0007-owner-only-actions-on-every-host.md',
    'phases/phase-09-failures-and-network/progress.md',
  ])
    assert.doesNotMatch(
      read(file),
      /refuses? (without a terminal )?under every name|under every name the agent/i,
      file,
    );
  assert.match(
    read('docs/decisions/0007-owner-only-actions-on-every-host.md'),
    /not refused[\s\S]{0,300}(alias|faked terminal)/i,
  );
});

test('an interrupt stamps only the record this run wrote, never the one before it', (t) => {
  const root = tempProject(t);
  put(root, '.phaseproof/state.json', JSON.stringify({ phase: '01' }));
  const file = join(root, '.phaseproof/runs/phase-01-sim.json');
  put(root, '.phaseproof/runs/phase-01-sim.json', JSON.stringify({ run: 'earlier', sealed: true }));
  markInterrupted(root, 'this-one');
  assert.equal(dig(parsed(readFileSync(file, 'utf8'), isRecord), 'interrupted'), undefined);
  markInterrupted(root, 'earlier');
  assert.match(
    textValue(dig(parsed(readFileSync(file, 'utf8'), isRecord), 'interrupted')),
    /^\d{4}-/,
  );
  markInterrupted(root, '');
  assert.equal(existsSync(file), true);
});
