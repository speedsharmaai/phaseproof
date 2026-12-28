import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { approvedProject, cliAsync, put, tempProject, parsed, isList } from './helpers';
import { MANIFEST, clone, fakeDocker } from './sim-fake';
import { benchOf } from './bench';
import { sealedNetwork } from '../src/sim';
import { projectName } from '../src/sim/io';
import { dockerDiagnostics as diagnose } from '../src/sim/io';
import type { FakeCall } from './bench';
import type { DockerResult } from '../src/sim';
import { first, dig, checked } from './guards';
import { setField, isRecord } from '../src/kernel';

// With no fake, the docker on PATH.
const diagnostics = (root: string, fake: FakeCall | null = null) =>
  diagnose({ root, docker: benchOf(fake).docker(root) });

function simProject(t: TestContext, manifest: object = MANIFEST, fakeOptions = {}) {
  const root = approvedProject(t);
  put(root, 'sim/sim.json', JSON.stringify(manifest));
  put(root, 'sim/compose.sim.yml', 'services: {}\n');
  const fake = fakeDocker({ project: projectName(root), ...fakeOptions });
  return { root, fake, bench: benchOf(fake.fn) };
}

const at = (calls: readonly string[], re: RegExp) => calls.findIndex((c) => re.test(c));

test('sim up gives compose its own project name and both compose files, then creates, inspects and starts, in that order', async (t) => {
  const { root, fake, bench } = simProject(t);
  const r = await bench.cliAsync(root, 'sim', 'up');
  assert.equal(r.code, 0, r.err);
  const project = projectName(root);
  assert.match(project, /^pp-sim-[0-9a-f]{8}$/);
  const config = fake.calls.find((c) => c.includes(' config '));
  assert.ok(
    config?.startsWith(
      `compose -p ${project} --project-directory ${root} -f ${join(root, 'docker-compose.yml')} -f ${join(root, 'sim/compose.sim.yml')} config`,
    ),
    config,
  );
  const made = at(fake.calls, / create --build$/);
  const inspected = at(fake.calls, /^inspect /);
  const started = at(fake.calls, / start$/);
  const probed = at(fake.calls, /^run /);
  assert.ok(
    at(fake.calls, / config /) < made &&
      made < inspected &&
      inspected < started &&
      started < probed,
    fake.calls.join('\n'),
  );
  assert.ok(
    fake.calls.every((c) => !c.startsWith('compose') || c.includes(`-p ${project} `)),
    'every compose call names the project',
  );
  assert.match(
    fake.calls.filter((c) => c.startsWith('ps ')).join(),
    new RegExp(`label=com\\.docker\\.compose\\.project=${project}`),
  );
});

test("the compose model that runs has no published ports except the door's", async (t) => {
  const { root, bench } = simProject(t);
  await bench.cliAsync(root, 'sim', 'up');
  const model = parsed(
    readFileSync(join(root, '.phaseproof/cache/phase-01-sim.compose.json'), 'utf8'),
    isRecord,
  );
  assert.equal(checked(dig(model, 'services', 'app'), isRecord)['ports'], undefined);
  assert.equal(checked(dig(model, 'services', 'door', 'ports'), isList).length, 1);
});

test('two projects get two compose project names, and one project always gets the same', (t) => {
  const [a, b] = [tempProject(t), tempProject(t)];
  assert.notEqual(projectName(a), projectName(b));
  assert.equal(projectName(a), projectName(a));
  assert.equal(sealedNetwork('pp-sim-0281ab21'), 'pp-sim-0281ab21_sealed');
});

test('sim up says which service it is waiting on, and prints the status it ended on', async (t) => {
  const { root, bench } = simProject(t);
  const r = await bench.cliAsync(root, 'sim', 'up');
  assert.match(r.out, /waiting on app \(starting\)/);
  assert.match(r.out, /sim up: 2 containers running, 1 services healthy in \d+ s/);
});

test('a service that never becomes healthy ends the run with its last 20 log lines, and removes everything', async (t) => {
  const { root, fake, bench } = simProject(t, MANIFEST, { health: 'starting' });
  const r = await bench.cliAsync(root, 'sim', 'up');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /service app was still starting after 1 seconds/);
  assert.match(r.err, /last 20 log lines of app:\nlog one\nlog two/);
  assert.match(r.err, /Everything was removed/);
  assert.ok(fake.calls.some((c) => c.startsWith('rm -f -v')));
  assert.equal(
    parsed(readFileSync(join(root, '.phaseproof/runs/phase-01-sim.json'), 'utf8'), isRecord)[
      'sealed'
    ],
    false,
  );
});

test('a service that exits is reported at once, with its logs', async (t) => {
  const { root, bench } = simProject(
    t,
    { ...clone(MANIFEST), timeoutSeconds: 60 },
    { exitCode: 3 },
  );
  const started = Date.now();
  const r = await bench.cliAsync(root, 'sim', 'up');
  assert.match(r.err, /service app stopped with exit code 3/);
  assert.match(r.err, /log one/);
  assert.ok(Date.now() - started < 30000);
});

test('a service that says it has a health check but has none is reported', async (t) => {
  const { root, bench } = simProject(t, MANIFEST, { noHealth: true });
  const r = await bench.cliAsync(root, 'sim', 'up');
  assert.match(r.err, /service app has no health check in its compose definition/);
});

test('a project of the same compose name that is already up is not touched', async (t) => {
  const { root, fake, bench } = simProject(t);
  await bench.cliAsync(root, 'sim', 'up');
  const again = await bench.cliAsync(root, 'sim', 'up');
  assert.notEqual(again.code, 0);
  assert.match(again.err, /already exists .*Run phaseproof sim down first/);
  assert.equal(fake.calls.filter((c) => / create /.test(c)).length, 1);
});

test('sim down removes by project and is safe to run twice', async (t) => {
  const { root, fake, bench } = simProject(t);
  await bench.cliAsync(root, 'sim', 'up');
  const first = await bench.cliAsync(root, 'sim', 'down');
  const second = await bench.cliAsync(root, 'sim', 'down');
  assert.match(first.out, /sim down: removed 2 containers, 1 network and 0 volumes of pp-sim-/);
  assert.match(second.out, /removed 0 containers, 0 networks and 0 volumes/);
  const removing = fake.calls.filter((c) => /^(rm|network rm|volume rm)/.test(c));
  assert.ok(
    removing.every((c) => /id-|net|-probe/.test(c)),
    removing.join('\n'),
  );
  assert.ok(
    fake.calls
      .filter((c) => /^(ps|network ls|volume ls)/.test(c))
      .every((c) => c.includes('label=com.docker.compose.project=pp-sim-')),
  );
});

test('sim status reads the containers, the seal and the mock journal', async (t) => {
  const { root, bench } = simProject(t, {
    ...clone(MANIFEST),
    services: { app: { health: 'healthcheck' } },
    mocks: { payments: { service: 'app', port: 8080 } },
  });
  assert.match((await bench.cliAsync(root, 'sim', 'status')).out, /no simulation is running/);
  await bench.cliAsync(root, 'sim', 'up');
  const r = await bench.cliAsync(root, 'sim', 'status');
  assert.match(r.out, /app +running \(healthy\)/);
  assert.match(r.out, /network: sealed/);
  assert.match(
    (await bench.cliAsync(root, 'sim', 'status', '--calls', 'ghost')).err,
    /ghost is not a mocked API/,
  );
  assert.notEqual((await bench.cliAsync(root, 'sim', 'status', '--bogus')).code, 0);
});

test('without docker the message says so in words', async (t) => {
  const root = approvedProject(t);
  put(root, 'sim/sim.json', JSON.stringify(MANIFEST));
  const saved = process.env['PATH'];
  setField(process.env, 'PATH', '');
  t.after(() => setField(process.env, 'PATH', saved));
  const r = await cliAsync(root, 'sim', 'up');
  assert.notEqual(r.code, 0);
  assert.match(
    r.err,
    /docker was not found on PATH\. phaseproof drives the docker command and installs nothing/,
  );
});

test(
  'a docker program on PATH is run with an argument array, nothing through a shell',
  { skip: process.platform === 'win32' ? 'the PATH tool is a shell script' : false },
  async (t) => {
    const root = approvedProject(t);
    const bin = join(tempProject(t), 'bin');
    mkdirSync(bin);
    const log = join(bin, 'calls.txt');
    put(
      bin,
      'docker',
      `#!/bin/sh\nfor a in "$@"; do printf '[%s]' "$a" >> '${log}'; done\nprintf '\\n' >> '${log}'\nexit 0\n`,
    );
    chmodSync(join(bin, 'docker'), 0o755);
    const saved = process.env['PATH'];
    setField(process.env, 'PATH', `${bin}${delimiter}${saved}`);
    t.after(() => setField(process.env, 'PATH', saved));
    const r = benchOf()
      .docker(root)
      .sync(['ps', '-a', '-q', '--filter', 'label=a b;$(touch pwned)']);
    assert.equal(r.status, 0);
    assert.equal(readFileSync(log, 'utf8'), '[ps][-a][-q][--filter][label=a b;$(touch pwned)]\n');
    assert.ok(!existsSync(join(root, 'pwned')));
  },
);

test('doctor says when docker is missing, the daemon is down, compose is old, or an image is for another chip', (t) => {
  const root = approvedProject(t);
  assert.deepEqual(diagnostics(root), [], 'a project with no sim/ is not asked about docker');
  put(root, 'sim/sim.json', JSON.stringify(MANIFEST));
  const run = (answers: (line: string) => DockerResult | null) => {
    return diagnostics(
      root,
      (args) => answers(args.join(' ')) ?? { status: 0, stdout: '', stderr: '' },
    );
  };
  assert.match(
    first(run((c) => (c.startsWith('version') ? { status: 1, stdout: '', stderr: 'down' } : null)))
      .text,
    /daemon is not answering/,
  );
  assert.match(
    run((c) =>
      c === 'compose version --short'
        ? { status: 0, stdout: 'v2.12.2\n', stderr: '' }
        : c.startsWith('version')
          ? { status: 0, stdout: '24.0.2', stderr: '' }
          : null,
    )
      .map((d) => d.text)
      .join('\n'),
    /docker compose 2\.12\.2 is older than 2\.18\.0/,
  );
  const arch = run((c) =>
    c.startsWith('version')
      ? { status: 0, stdout: '24', stderr: '' }
      : c === 'compose version --short'
        ? { status: 0, stdout: '2.18.1', stderr: '' }
        : c.startsWith('info')
          ? { status: 0, stdout: 'aarch64\n', stderr: '' }
          : c.startsWith('image inspect')
            ? { status: 0, stdout: 'amd64\n', stderr: '' }
            : null,
  );
  assert.match(
    arch.map((d) => d.text).join('\n'),
    /curlimages\/curl:8\.24\.0@sha256:[0-9a-f]+ is built for amd64, this machine runs arm64/,
  );
  assert.ok(arch.some((d) => d.level === 'ok' && /docker compose 2\.18\.1/.test(d.text)));
});

test('doctor takes the oldest compose it knows as new enough, and names a missing plugin and a manifest it cannot read', (t) => {
  const root = approvedProject(t);
  put(root, 'sim/sim.json', '{ not json');
  const run = (compose: DockerResult) => {
    return diagnostics(root, (args) =>
      args[0] === 'compose' && args[1] === 'version'
        ? compose
        : { status: 0, stdout: '24', stderr: '' },
    )
      .map((d) => `${d.level} ${d.text}`)
      .join('\n');
  };
  const oldest = run({ status: 0, stdout: 'v2.18.0\n', stderr: '' });
  assert.match(oldest, /^ok docker compose 2\.18\.0$/m);
  assert.match(oldest, /^warn sim\/sim\.json has problems; sim up will say which$/m);
  assert.match(
    run({ status: 1, stdout: '', stderr: 'no such command' }),
    /the docker compose plugin was not found/,
  );
});
