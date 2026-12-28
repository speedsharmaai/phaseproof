import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkManifest, HSTS_NAMES } from '../src/sim';
import { checkScenario } from '../src/sim';
import { loadScenarios } from '../src/sim/io';
import { benchOf } from './bench';
import { judgeSeal, playScenario } from './sim-calls';
import { PINNED, imageRef, BrowserFail } from '../src/sim';
import { browserDiagnostics as diagnose, checkFiles, referencesFor as copies } from '../src/sim/io';
import { EvidenceError } from '../src/sim';
import { collect, copyHashed, readShots } from '../src/sim/io';
import { keepNewest as keep } from '../src/sim/io';
import { compareScreens, describe, judge } from '../src/sim';
import { compareScenario } from '../src/sim/io';
import { reasonText } from '../src/sim';
import { doorSpec } from '../src/sim';
import { projectName } from '../src/sim/io';
import { git, parsed, tempProject, range, waitFor, isList } from './helpers';
import { isContainer, MANIFEST, type Container } from './sim-fake';
import {
  browserFake as makeBrowserFake,
  output,
  renameApp,
  type BrowserOptions,
} from './sim-browser-fake';
import { scenario, simRig, type Rig, type RigOptions } from './sim-run-fake';
import { CLI_CHILD } from './places';
import { setField, textValue, parseJson } from '../src/kernel';
import type { Duplex } from 'node:stream';
import type { Run } from '../src/sim/compare/captures';
import { loadManifest } from '../src/sim/io/environment/manifest';
import {
  first,
  isBoolean,
  isNumber,
  isText,
  listOfKind,
  must,
  optional,
  portOf,
  shape,
} from './guards';

const lf = (text: string) => text.replace(/\r\n/g, '\n');

const POSIX =
  process.platform === 'win32' ? 'no process groups or symbolic links on Windows' : false;
const VERSION = '1.65.2';
const FIXTURE = fileURLToPath(new URL('./fixtures/browser-inspect.json', import.meta.url));
const sha = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');
const BROWSER = { playwright: VERSION, app: { service: 'web', port: 3000 } };
const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const SHOTS = scenario([{ kind: 'browser', says: 'Look at the page.', test: 'shots.spec.mjs' }]);
const TESTS = {
  'sim/browser/package.json': JSON.stringify({ devDependencies: { '@playwright/test': VERSION } }),
  'sim/browser/package-lock.json': JSON.stringify({
    packages: { 'node_modules/@playwright/test': { version: VERSION } },
  }),
  'sim/browser/shots.spec.mjs': '// the test\n',
};
const ctxOf = (extra: { readonly browser?: unknown } = {}) => ({
  door: { web: 3000 },
  mocks: {},
  services: { web: {} },
  browser: BROWSER,
  ...extra,
});
const problems = (step: Readonly<Record<string, unknown>>, ctx: ReturnType<typeof ctxOf>) =>
  checkScenario(scenario([step]), ctx)
    .map((p) => `${p.key}: ${p.message}`)
    .join('\n');

test('the realtime step: one good form is accepted and the four format mistakes are each refused', () => {
  const good = {
    kind: 'realtime',
    says: 'Send and wait.',
    path: '/ws',
    send: { text: 'hi' },
    match: { type: 'message' },
    within: 5,
  };
  assert.equal(problems(good, ctxOf()), '');
  assert.match(problems({ ...good, send: undefined }, ctxOf()), /send: is missing/);
  assert.match(
    problems({ ...good, within: 0 }, ctxOf()),
    /within: must be a whole number of seconds/,
  );
  assert.match(problems({ ...good, path: 'ws' }, ctxOf()), /path: must start with one "\/"/);
  assert.match(problems({ ...good, match: {} }, ctxOf()), /match: must name at least one field/);
  assert.match(
    problems({ ...good, door: 'other' }, ctxOf()),
    /door: must be a service listed under door/,
  );
});

test('the browser step: a test file in sim/browser/ and a size from sim.json, and only with a browser section', () => {
  const step = { kind: 'browser', says: 'Look.', test: 'a.spec.mjs' };
  assert.equal(problems(step, ctxOf()), '');
  assert.match(
    problems({ ...step, test: '../a.spec.mjs' }, ctxOf()),
    /test: must be the name of one file/,
  );
  assert.match(
    problems({ ...step, test: `${'a'.repeat(1e6)}.spec.mjs` }, ctxOf()),
    /test: must be/,
  );
  assert.match(problems(step, ctxOf({ browser: undefined })), /needs a "browser" section/);
  assert.match(
    problems({ ...step, viewport: 'phone' }, ctxOf()),
    /viewport: must be one of the sizes/,
  );
  assert.equal(
    problems(
      { ...step, viewport: 'phone', timeout: 300 },
      ctxOf({ browser: { ...BROWSER, viewports: { desktop: {}, phone: {} } } }),
    ),
    '',
  );
});

test('sim.json browser section: pinned version, the app, sizes, mode; a service Chromium forces to https is refused; host mode needs a command', () => {
  const check = (browser: unknown) =>
    checkManifest({
      ...MANIFEST,
      services: { app: { health: 'healthcheck' }, web: { health: 'healthcheck' } },
      door: { web: 3000 },
      browser,
    })
      .map((p) => p.key)
      .join();
  assert.equal(check(BROWSER), '');
  assert.equal(
    check({
      ...BROWSER,
      viewports: { desktop: { width: 1280, height: 720 }, phone: { width: 390, height: 844 } },
    }),
    '',
  );
  assert.equal(check({ ...BROWSER, mode: 'host', command: ['npx', 'playwright', 'test'] }), '');
  assert.match(check({ ...BROWSER, playwright: '^1.65' }), /browser.playwright/);
  assert.match(check({ ...BROWSER, mode: 'host' }), /browser.command/);
  assert.match(check({ ...BROWSER, command: ['x'] }), /browser.command/);
  assert.match(
    check({ ...BROWSER, viewports: { desktop: { width: 10, height: 720 } } }),
    /browser.viewports.desktop/,
  );
  assert.match(check({ ...BROWSER, app: { service: 'nope', port: 3000 } }), /browser.app/);
  assert.match(
    check({ ...BROWSER, app: { service: 'app', port: 3000 } }),
    /browser.app.service/,
    'app is a name Chromium opens over https',
  );
  assert.ok(HSTS_NAMES.includes('app') && HSTS_NAMES.includes('dev'));
  assert.match(check({ ...BROWSER, extra: 1 }), /^browser$/);
});

// --- the realtime step against a real WebSocket server

type Opened = (send: (text: string) => void, socket: Duplex) => unknown;

function wsServer(t: TestContext, onOpen: Opened) {
  const server = createServer();
  const sockets = new Set<Duplex>();
  server.on('upgrade', (req, socket) => {
    sockets.add(socket);
    const accept = createHash('sha1')
      .update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.on('error', () => {});
    const frame = (text: string) => {
      const body = Buffer.from(text);
      const head =
        body.length < 126
          ? Buffer.from([0x81, body.length])
          : body.length < 65536
            ? Buffer.from([0x81, 126, body.length >> 8, body.length & 255])
            : Buffer.concat([
                Buffer.from([0x81, 127, 0, 0, 0, 0]),
                Buffer.from([
                  (body.length >> 24) & 255,
                  (body.length >> 16) & 255,
                  (body.length >> 8) & 255,
                  body.length & 255,
                ]),
              ]);
      return Buffer.concat([head, body]);
    };
    socket.on('data', () => onOpen((text: string) => socket.write(frame(text)), socket));
  });
  server.listen(0, '127.0.0.1');
  t.after(() => {
    sockets.forEach((x) => x.destroy());
    server.close();
  });
  return new Promise<number>((done) => server.on('listening', () => done(portOf(server))));
}
const rt = (port: number, step: object) =>
  playScenario(
    {
      bench: benchOf(),
      root: tempProjectDir(),
      manifest: { mocks: {} },
      door: { web: port },
      secrets: [],
      dir: tempProjectDir(),
    },
    's',
    {
      steps: [
        {
          kind: 'realtime',
          says: 'x',
          path: '/ws',
          send: { text: 'hi' },
          match: { type: 'message' },
          within: 3,
          ...step,
        },
      ],
    },
  );
const dirs: string[] = [];
function tempProjectDir() {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-rt-')));
  dirs.push(d);
  return d;
}
test.after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true, maxRetries: 5 })));
const hasWs =
  typeof globalThis.WebSocket === 'function'
    ? false
    : 'this Node has no built-in WebSocket (Node 20)';

test(
  'realtime: the matching message is found, and other frames, non-JSON frames and one over 256 KB are skipped',
  { skip: hasWs },
  async (t) => {
    const port = await wsServer(t, (send) => {
      send('not json');
      send(JSON.stringify({ type: 'history', pad: 'x'.repeat(300 * 1024) }));
      send(JSON.stringify({ type: 'other' }));
      send(JSON.stringify({ type: 'message', message: { text: 'hi' } }));
    });
    const r = await rt(port, { match: { type: 'message', 'message.text': 'hi' } });
    assert.equal(r.ok, true, JSON.stringify(r));
  },
);

test(
  'realtime: no match within the limit fails in seconds, a flood fails, and a closed socket is said',
  { skip: hasWs },
  async (t) => {
    const port = await wsServer(t, (send) => send(JSON.stringify({ type: 'tick' })));
    const started = Date.now();
    const none = await rt(port, { within: 1 });
    assert.deepEqual([none.ok, none.steps[0]?.['why']], [false, 'no-message']);
    assert.ok(Date.now() - started < 5000);
    const flood = await wsServer(t, (send) => {
      for (const i of range(700)) send(JSON.stringify({ type: 'tick', i }));
    });
    assert.equal((await rt(flood, { within: 3 })).steps[0]?.['why'], 'too-many');
    const closing = await wsServer(t, (_send, socket) => socket.end());
    assert.equal((await rt(closing, { within: 3 })).steps[0]?.['why'], 'closed');
    assert.equal((await rt(1, { within: 2 })).steps[0]?.['why'], 'unreachable');
  },
);

test('realtime: a Node without WebSocket (Node 20) fails the step with "this step needs Node 22" and does not crash', async () => {
  const saved = globalThis.WebSocket;
  Reflect.deleteProperty(globalThis, 'WebSocket');
  try {
    const dir = tempProjectDir();
    const lines: string[] = [];
    const ctx = {
      bench: benchOf(),
      root: dir,
      manifest: { mocks: {} },
      door: { web: 1 },
      secrets: [],
      dir,
    };
    const r = await playScenario(
      ctx,
      's',
      {
        steps: [
          { kind: 'realtime', says: 'x', path: '/ws', send: 'hi', match: { a: 1 }, within: 1 },
        ],
      },
      (l) => lines.push(l),
    );
    assert.deepEqual([r.ok, r.steps[0]?.['why']], [false, 'node22']);
    assert.match(
      lines.join('\n'),
      /this step needs Node 22, which has WebSocket built in\. This is Node \d+/,
    );
  } finally {
    if (saved) setField(globalThis, 'WebSocket', saved);
  }
});

test('doctor says a scenario that uses the realtime step needs Node 22, on Node 20 and not on 22; the check reads files with a size limit', (t) => {
  const root = tempProject(t);
  mkdirSync(join(root, 'sim/scenarios'), { recursive: true });
  writeFileSync(
    join(root, 'sim/scenarios/chat.json'),
    JSON.stringify({ steps: [{ kind: 'realtime' }] }),
  );
  writeFileSync(join(root, 'sim/scenarios/big.json'), `${' '.repeat(1e6)}"kind": "realtime"`);
  const on20 = diagnostics(root, { node: '20.11.0' });
  assert.match(
    textValue(on20[0]?.text),
    /^chat\.json uses the realtime step, and this step needs Node 22 \(this is Node 20\.11\.0\)/,
  );
  assert.deepEqual(diagnostics(root, { node: '22.1.0' }), []);
});

// --- the files, the image and the run

test('the Playwright version in the test files, the lockfile and sim.json must be the same release, or the step refuses before any docker call', (t) => {
  const root = tempProject(t);
  const spec = { version: VERSION };
  const put = (rel: string, text: string) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  for (const [rel, text] of Object.entries(TESTS)) put(rel, text);
  checkFiles(root, spec.version);
  const refused = (re: RegExp) =>
    assert.throws(
      () => checkFiles(root, spec.version),
      (e) => e instanceof BrowserFail && re.test(e.message),
    );
  put(
    'sim/browser/package.json',
    JSON.stringify({ devDependencies: { '@playwright/test': '^1.65.2' } }),
  );
  refused(/asks for @playwright\/test \^1\.65\.2, but sim\.json pins Playwright 1\.65\.2/);
  put('sim/browser/package.json', TESTS['sim/browser/package.json']);
  put(
    'sim/browser/package-lock.json',
    JSON.stringify({ packages: { 'node_modules/@playwright/test': { version: '1.64.0' } } }),
  );
  refused(/locks @playwright\/test 1\.64\.0, not 1\.65\.2/);
  put('sim/browser/package-lock.json', TESTS['sim/browser/package-lock.json']);
  assert.throws(() => checkFiles(root, '1.1.1'), /knows the image for 1\.65\.2 only/);
  mkdirSync(join(root, 'sim/browser/node_modules'));
  refused(/node_modules exists/);
  rmSync(join(root, 'sim/browser/node_modules'), { recursive: true });
  put('sim/browser/package.json', `{"x":"${'a'.repeat(1.1e6)}"}`);
  refused(/larger than 1 MB/);
  rmSync(join(root, 'sim/browser/package-lock.json'));
  put('sim/browser/package.json', TESTS['sim/browser/package.json']);
  refused(/package-lock\.json was not found/);
});

// The check reads the version of this Node, which a test names.
const diagnostics = (root: string, { node }: { readonly node: string }) =>
  diagnose(benchOf().machine(root), { node });

test('the image is pinned by version and by index digest, and the pin is the one the scope names', () => {
  assert.equal(
    imageRef(VERSION),
    'mcr.microsoft.com/playwright:v1.65.2-noble@sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5',
  );
  assert.match(PINNED[VERSION].size, /1 GB/);
});

// Puts the browser's docker commands in front of the rig's, for the runs made after this.
const browserFake = (rig: Rig, o: BrowserOptions = {}) => {
  const signal = () => bench.stopper.signal();
  const made = makeBrowserFake(rig.fn, rig.root, { ...o, signal });
  const bench = benchOf(made.fn);
  setField(rig, 'bench', bench);
  return made.box;
};
type Extra = { readonly manifest?: object; readonly scope?: string; readonly rig?: RigOptions };

const rigOf = (t: TestContext, extra: Extra = {}) =>
  simRig(t, {
    scenarios: { shots: SHOTS },
    files: TESTS,
    manifest: {
      services: { web: { health: 'healthcheck' } },
      door: { web: 3000 },
      browser: BROWSER,
      ...extra.manifest,
    },
    ...(extra.scope === undefined ? {} : { scope: extra.scope }),
    fakeOptions: { mutate: renameApp },
    ...extra.rig,
  });
const isKept = shape({
  kind: isText,
  name: isText,
  scenario: isText,
  step: isText,
  file: isText,
  sha256: isText,
  size: isNumber,
  verdict: optional(isText),
});
const isRecorded = shape({
  run: isText,
  role: isText,
  counts: isBoolean,
  why: listOfKind(isText),
  browser: optional(
    shape({
      mode: isText,
      sealed: isBoolean,
      imageId: optional(isText),
      image: optional(isText),
    }),
  ),
  evidence: optional(listOfKind(isKept)),
  scenarios: listOfKind(shape({ steps: listOfKind(shape({ why: optional(isText) })) })),
});
const record = (root: string) => {
  const dir = join(root, '.phaseproof/runs/sim');
  return readdirSync(dir)
    .filter((n) => n.startsWith('phase-'))
    .sort()
    .map((n) => parsed(readFileSync(join(dir, n), 'utf8'), isRecorded));
};
const run = async (rig: Rig, ...names: string[]) =>
  rig.bench.cliAsync(rig.root, 'sim', 'run', ...names);

test('a browser step: the image is built before the seal from the pinned base and the lockfile, and run once on the sealed network with a read-only mount', async (t) => {
  const rig = await rigOf(t);
  const box = browserFake(rig);
  const r = await run(rig);
  assert.equal(r.code, 0, r.err + r.out);
  const [build] = box.builds;
  assert.deepEqual(build?.files, ['Dockerfile', 'package-lock.json', 'package.json']);
  assert.ok(build?.dockerfile.startsWith(`FROM ${imageRef(VERSION)}\n`), build.dockerfile);
  assert.match(build?.dockerfile, /RUN npm ci --ignore-scripts/);
  assert.ok(build?.args.includes('--pull=false'), 'the build never pulls the base');
  assert.ok(
    box.order.indexOf('build') < box.order.indexOf('compose create'),
    'the browser image is built before the simulation is created',
  );
  const project = projectName(rig.root);
  const args = box.args.join(' ');
  assert.match(
    args,
    new RegExp(
      `--label com\\.docker\\.compose\\.project=${project} --network ${project}_sealed --init --shm-size 512m --mount type=bind,source=${join(rig.root, 'sim/browser').replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')},target=/work/tests,readonly`,
    ),
  );
  assert.doesNotMatch(args, /--ipc|-p |--publish|--privileged|--network host/);
  assert.match(
    args,
    /sha256:browserimg npx playwright test/,
    'the container runs the image that was just built, by id',
  );
  const calls = rig.calls.join('\n');
  assert.ok(
    box.order.indexOf('create') < box.order.indexOf('inspect', box.order.indexOf('create')) &&
      box.order.indexOf('inspect', box.order.indexOf('create')) < box.order.indexOf('start'),
    'the seal is checked after create and before start',
  );
  assert.ok(box.order.lastIndexOf('rm') > box.order.indexOf('cp'), calls);
  const [rec] = record(rig.root);
  assert.deepEqual(
    [rec?.browser?.mode, rec?.browser?.sealed, rec?.browser?.imageId, rec?.browser?.image],
    ['container', true, 'sha256:browserimg', imageRef(VERSION)],
  );
  assert.equal(rec?.counts, true, rec?.why.join());
  assert.match(r.out, /browser: in a container on the sealed network \(Playwright 1\.65\.2/);
});

test('evidence is copied out after the container exits, hashed after the copy, and listed in the run record, not only in cache', async (t) => {
  const rig = await rigOf(t);
  const box = browserFake(rig);
  const r = await run(rig);
  assert.equal(r.code, 0, r.err);
  assert.ok(
    box.order.indexOf('start') < box.order.lastIndexOf('cp'),
    'copied out after start returned',
  );
  const rec = first(record(rig.root));
  const evidence = must(rec.evidence);
  assert.deepEqual(
    evidence.map((e) => [e.kind, e.name, e.scenario, e.step]),
    [
      ['screenshot', 'composer', 'shots', 'step-1'],
      ['screenshot', 'heading', 'shots', 'step-1'],
      ['video', 'shots-a-test', 'shots', 'step-1'],
    ],
  );
  const folder = join(rig.root, '.phaseproof/cache/sim', rec.run, 'evidence');
  for (const e of evidence) {
    assert.equal(e.sha256, sha(readFileSync(join(folder, e.file))), e.file);
    assert.equal(e.size, lstatSync(join(folder, e.file)).size);
  }
  assert.match(textValue(evidence[0]?.file), /^shots\.step-1\.screenshot\.composer\.png$/);
  assert.equal(
    readdirSync(join(rig.root, '.phaseproof/cache/sim', rec.run)).includes('browser-raw'),
    true,
    'the raw folder is the only thing besides evidence and step files',
  );
  assert.deepEqual(
    git(rig.root, 'status', '--porcelain', '--', '.phaseproof/cache').trim(),
    '',
    'cache/ is ignored by git',
  );
  assert.match(r.out, /evidence: 1 video, 2 screenshots in \.phaseproof\/cache\/sim\//);
});

test('a container the seal check does not accept is never started, is removed, and the reason names it: an honest twin per field', async (t) => {
  const twins: Readonly<Record<string, [Mutate, RegExp]>> = {
    'a shared IPC namespace': [
      (c) => setField(c.HostConfig, 'IpcMode', 'host'),
      /shares a namespace with the host.*IpcMode/,
    ],
    'a second network': [
      (c) => setField(c.NetworkSettings.Networks, 'bridge', {}),
      /not to the sealed network alone/,
    ],
    'a published port': [
      (c) => setField(c.HostConfig, 'PortBindings', { '80/tcp': [{ HostIp: '', HostPort: '80' }] }),
      /publishes port 80/,
    ],
    'a mount outside sim/': [
      (c) => setField(first(c.Mounts), 'Source', tmpdir()),
      /not inside sim\//,
    ],
    'a writable test mount': [
      (c) => setField(first(c.Mounts), 'RW', true),
      /sim\/browser mount must be read-only/,
    ],
    'a second mount': [(c) => c.Mounts.push({ ...first(c.Mounts) }), /exactly one mount/],
  };
  for (const [what, [mutate, re]] of Object.entries(twins)) {
    await t.test(what, async (t2) => {
      const rig = await rigOf(t2);
      const box = browserFake(rig, { mutate });
      const r = await run(rig);
      assert.notEqual(r.code, 0);
      assert.match(r.err + r.out, re);
      assert.equal(box.started, undefined, 'not started');
      assert.equal(box.made, false, 'removed');
    });
  }
});

test('a container that changed while it ran is refused after the run, and nothing is copied out of it', async (t) => {
  const rig = await rigOf(t);
  const box = browserFake(rig, {
    mutate: (c) => {
      if (box.started) setField(first(c.Mounts), 'RW', true);
    },
  });
  const r = await run(rig);
  assert.notEqual(r.code, 0);
  assert.match(r.err + r.out, /not sealed after the browser/);
  assert.deepEqual([box.order.filter((verb) => verb === 'cp').length, box.made], [0, false]);
});

test('a browser container that hangs is stopped at the limit, removed, and the step fails; the evidence so far is kept', async (t) => {
  const rig = await rigOf(t, {
    rig: {
      scenarios: {
        shots: scenario([
          { kind: 'browser', says: 'Look at the page.', test: 'shots.spec.mjs', timeout: 1 },
        ]),
      },
    },
  });
  const box = browserFake(rig, { hang: true });
  const started = Date.now();
  const r = await run(rig);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /did not finish within 1 seconds and was stopped/);
  assert.ok(Date.now() - started < 20000);
  assert.deepEqual([box.killed, box.made], [true, false]);
  assert.ok(box.order.includes('kill'));
});

test("the step limit reaches docker: 180 seconds by default, the sim.json value when set, the step's own when it has one", async (t) => {
  const limit = async (t2: TestContext, extra: Extra) => {
    const rig = await rigOf(t2, extra);
    const box = browserFake(rig);
    assert.equal((await run(rig)).code, 0);
    return box.startTimeout;
  };
  await t.test('default', async (t2) => assert.equal(await limit(t2, {}), 180000));
  await t.test('sim.json', async (t2) =>
    assert.equal(
      await limit(t2, { manifest: { browser: { ...BROWSER, timeoutSeconds: 45 } } }),
      45000,
    ),
  );
  await t.test('the step', async (t2) =>
    assert.equal(
      await limit(t2, {
        rig: {
          scenarios: {
            shots: scenario([
              { kind: 'browser', says: 'Look.', test: 'shots.spec.mjs', timeout: 90 },
            ]),
          },
        },
      }),
      90000,
    ),
  );
});

test('more than 4 MB of output is said to be that, and a docker cp out that fails fails the step, with the container removed', async (t) => {
  const big = await rigOf(t);
  browserFake(big, { cut: 'too-large' });
  const r = await run(big);
  assert.match(r.out, /the browser printed more than 4 MB of output and was stopped/);
  assert.doesNotMatch(r.out, /did not finish within/);
  await t.test('cp out', async (t2) => {
    const rig = await rigOf(t2);
    const box = browserFake(rig, { cpOutFails: true });
    const out = await run(rig);
    assert.notEqual(out.code, 0);
    assert.match(out.out, /docker cp did not finish \(exit 1\): no such container/);
    assert.equal(box.made, false);
    assert.equal(first(record(rig.root)).evidence, undefined);
  });
});

test('a failing browser test fails the step with its last lines, and its video is still kept', async (t) => {
  const rig = await rigOf(t);
  browserFake(rig, { exit: 1 });
  const r = await run(rig);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /sim run \(after\).*FAILED: shots/);
  const [rec] = record(rig.root);
  assert.equal(rec?.scenarios[0]?.steps[0]?.why, 'test');
  assert.ok(rec?.evidence?.some((e) => e.kind === 'video'));
});

test('the browser image is not on the machine: the step names it and its size, pulls nothing and builds nothing', async (t) => {
  const rig = await rigOf(t);
  const box = browserFake(rig, { absent: true });
  const r = await run(rig);
  assert.notEqual(r.code, 0);
  assert.match(
    r.err,
    /the browser image mcr\.microsoft\.com\/playwright:v1\.65\.2-noble@sha256:d25b33f3.*about 1 GB.*phaseproof sim pull-browser/,
  );
  assert.deepEqual(
    box.order.filter((c) => ['pull', 'build', 'create'].includes(c)),
    [],
  );
  assert.equal(rig.calls.filter((c) => c.startsWith('pull')).length, 0);
});

test('sim pull-browser --check names the image and its size and pulls nothing; without --check it pulls once, and not when the image is there', async (t) => {
  const rig = await rigOf(t);
  const pulls: string[] = [];
  setField(
    rig,
    'bench',
    benchOf((args) => {
      if (args[0] === 'image' && args[1] === 'inspect')
        return pulls.length
          ? ok('sha256:base')
          : { status: 1, stdout: '', stderr: 'no such image' };
      if (args[0] === 'pull') return (pulls.push(args.join(' ')), ok());
      return rig.fn(args);
    }),
  );
  const absent = await rig.bench.cliAsync(rig.root, 'sim', 'pull-browser', '--check');
  assert.match(
    absent.out,
    /browser image: mcr\.microsoft\.com\/playwright:v1\.65\.2-noble@sha256:.*\nsize: about 1 GB.*\nstate: not present/,
  );
  assert.deepEqual(pulls, []);
  assert.equal((await rig.bench.cliAsync(rig.root, 'sim', 'pull-browser', '--now')).code, 1);
  assert.equal((await rig.bench.cliAsync(rig.root, 'sim', 'pull-browser')).code, 0);
  assert.equal((await rig.bench.cliAsync(rig.root, 'sim', 'pull-browser')).code, 0);
  assert.deepEqual(pulls, [`pull ${imageRef(VERSION)}`]);
  const r = await rig.bench.cliAsync(rig.root, 'sim', 'pull-browser', '--check');
  assert.match(r.out, /state: present/);
});

test('host mode runs the command on this machine, is recorded "browser not sealed", and never counts as proof', async (t) => {
  const script =
    "import { mkdirSync, writeFileSync } from 'node:fs';\nconst o = process.env.PP_OUT;\nmkdirSync(`${o}/results/host-test`, { recursive: true });\nwriteFileSync(`${o}/results/host-test/video.webm`, 'v');\nwriteFileSync('host-ran.txt', `${process.env.PP_APP_URL} ${process.env.PP_MODE}`);\n";
  const rig = await rigOf(t, {
    manifest: { browser: { ...BROWSER, mode: 'host', command: [process.execPath, 'host.mjs'] } },
    rig: { files: { ...TESTS, 'sim/browser/host.mjs': script } },
  });
  const box = browserFake(rig);
  const r = await run(rig);
  assert.equal(box.created, undefined, 'no container was made for the browser');
  assert.match(r.out, /browser: NOT sealed \(it ran on this machine\)\. This run is never proof/);
  const [rec] = record(rig.root);
  assert.deepEqual([rec?.browser?.mode, rec?.browser?.sealed, rec?.counts], ['host', false, false]);
  assert.match(textValue(rec?.why.join()), /browser not sealed/);
  assert.match(
    readFileSync(join(rig.root, 'sim/browser/host-ran.txt'), 'utf8'),
    /^http:\/\/127\.0\.0\.1:\d+ write$/,
  );
  assert.equal(rec?.evidence?.[0]?.kind, 'video');
  assert.notEqual(r.code, 0, 'and sim run says so');
});

test('host mode is "browser not sealed" for any run with a browser step, also when the step never ran', async (t) => {
  const steps = [
    { kind: 'request', says: 'Ask.', method: 'GET', path: '/health', expect: { status: 500 } },
    { kind: 'browser', says: 'Look.', test: 'shots.spec.mjs' },
  ];
  const rig = await rigOf(t, {
    manifest: { browser: { ...BROWSER, mode: 'host', command: [process.execPath, 'host.mjs'] } },
    rig: { scenarios: { shots: scenario(steps) }, files: { ...TESTS, 'sim/browser/host.mjs': '' } },
  });
  browserFake(rig);
  await run(rig);
  const [rec] = record(rig.root);
  assert.ok(rec);
  assert.equal(rec.evidence, undefined);
  assert.deepEqual([rec.browser?.mode, rec.counts], ['host', false]);
  assert.match(rec.why.join(), /browser not sealed/);
});

// --- evidence

test(
  'evidence: symbolic links are never followed, two files with one name are refused, a video over 50 MB is flagged, old runs are pruned by position',
  { skip: POSIX },
  (t) => {
    const dir = tempProject(t);
    const raw = join(dir, 'raw');
    const put = (rel: string, bytes: string) => {
      mkdirSync(dirname(join(raw, rel)), { recursive: true });
      writeFileSync(join(raw, rel), bytes);
    };
    put('shots/index.json', '[]');
    put('results/a/video.webm', 'v');
    symlinkSync('/etc/passwd', join(raw, 'results/a/trace.zip'));
    put('results/deep/er/er/er/er/er/er/er/er/er/video.webm', 'too deep');
    const found = collect(raw, join(dir, 'ev'), { scenario: 's', step: 'step-1' });
    assert.deepEqual(
      found.map((e) => e.file),
      ['s.step-1.video.a.webm'],
    );
    put('results/b/a/video.webm', 'w');
    put('results/c/a/video.webm', 'x');
    assert.throws(
      () => collect(raw, join(dir, 'ev2'), { scenario: 's', step: 'step-1' }),
      EvidenceError,
    );
    const big = join(raw, 'results/big/video.webm');
    mkdirSync(dirname(big), { recursive: true });
    writeFileSync(big, '');
    truncateSync(big, 51 * 1024 * 1024);
    rmSync(join(raw, 'results/b'), { recursive: true });
    rmSync(join(raw, 'results/c'), { recursive: true });
    const large = collect(raw, join(dir, 'ev3'), { scenario: 's', step: 'step-1' }).find(
      (e) => e.name === 'big',
    );
    assert.equal(large?.large, true);
    assert.equal(large?.sha256, sha(Buffer.alloc(51 * 1024 * 1024)));
  },
);

test(
  'evidence: a screenshot the index lists but the folder does not hold as a plain file fails the step and names the file; copyHashed vouches for the bytes it wrote',
  { skip: POSIX },
  (t) => {
    const dir = tempProject(t);
    const raw = join(dir, 'raw');
    mkdirSync(join(raw, 'shots'), { recursive: true });
    const index = (extra = {}) =>
      writeFileSync(
        join(raw, 'shots/index.json'),
        JSON.stringify([{ name: 'heading', file: 'heading.png', verdict: 'written', ...extra }]),
      );
    const run = () => collect(raw, join(dir, 'ev'), { scenario: 's', step: 'step-1' });
    index();
    assert.throws(run, /shots\/heading\.png is missing, or is a link/);
    writeFileSync(join(dir, 'secret.png'), 'not ours');
    symlinkSync(join(dir, 'secret.png'), join(raw, 'shots/heading.png'));
    assert.throws(run, /shots\/heading\.png is missing, or is a link/);
    rmSync(join(raw, 'shots/heading.png'));
    writeFileSync(join(raw, 'shots/heading.png'), 'png');
    assert.equal(run().length, 1);
    index({ verdict: 'changed', diff: 'heading.diff.png' });
    assert.throws(run, /shots\/heading\.diff\.png is missing/);
    writeFileSync(join(raw, 'shots/heading.diff.png'), '');
    truncateSync(join(raw, 'shots/heading.diff.png'), 1024 ** 3 + 1);
    assert.throws(run, /shots\/heading\.diff\.png is larger than 1 GB/);
    const from = join(dir, 'a.bin');
    writeFileSync(from, 'one two three');
    const got = copyHashed(from, join(dir, 'b.bin'));
    assert.deepEqual(got, { size: 13, sha256: sha('one two three') });
    assert.equal(sha(readFileSync(join(dir, 'b.bin'))), got.sha256);
    symlinkSync(from, join(dir, 'link.bin'));
    assert.throws(
      () => copyHashed(join(dir, 'link.bin'), join(dir, 'c.bin')),
      'a link swapped in for the file is refused',
    );
    writeFileSync(join(dir, 'other.bin'), 'keep');
    symlinkSync(join(dir, 'other.bin'), join(dir, 'planted.bin'));
    copyHashed(from, join(dir, 'planted.bin'));
    assert.equal(
      readFileSync(join(dir, 'other.bin'), 'utf8'),
      'keep',
      'a link already at the target is replaced, not written through',
    );
    assert.equal(readFileSync(join(dir, 'planted.bin'), 'utf8'), 'one two three');
  },
);

test('evidence: pruning keeps the newest 3 runs of the phase by their place in the list, even when the clock says they are all the same millisecond', (t) => {
  const root = tempProject(t);
  const cache = join(root, 'cache');
  const make = (run: string, record = true) => {
    mkdirSync(join(cache, run, 'evidence'), { recursive: true });
    writeFileSync(join(cache, run, 'evidence', 'x'), 'x');
    if (record) {
      mkdirSync(join(root, '.phaseproof/runs/sim'), { recursive: true });
      writeFileSync(join(root, `.phaseproof/runs/sim/${run}.json`), '{}');
    }
  };
  make('cut-off', false);
  const gone: string[] = [];
  for (const run of ['r1', 'r2', 'r3', 'r4', 'r5']) {
    make(run);
    gone.push(
      ...keep(root, {
        phase: '01',
        run: run,
        cacheDir: cache,
        protect: run === 'r5' ? ['r3'] : [],
      }),
    );
  }
  assert.deepEqual(gone, ['r1', 'r2'].concat([]));
  assert.deepEqual(
    ['r1', 'r2', 'r3', 'r4', 'r5'].filter((r) => existsSync(join(cache, r, 'evidence'))),
    ['r3', 'r4', 'r5'],
  );
  make('o1');
  keep(root, { phase: '02', run: 'o1', cacheDir: cache });
  assert.ok(existsSync(join(cache, 'o1', 'evidence')), 'another phase is not counted');
  assert.ok(!existsSync(join(cache, 'r1', 'evidence')));
  assert.ok(
    !existsSync(join(cache, 'cut-off')),
    'a run folder with no record (cut off by a signal) is removed with the next prune, and the current run and its records are not',
  );
  assert.ok(existsSync(join(cache, 'o1', 'evidence')));
  const outside = join(root, 'outside');
  mkdirSync(join(outside, 'evidence'), { recursive: true });
  const order = join(root, '.phaseproof/runs/sim-evidence.json');
  writeFileSync(
    order,
    JSON.stringify([
      { phase: '03', run: '../outside' },
      ...parsed(readFileSync(order, 'utf8'), isList),
    ]),
  );
  for (const run of ['p1', 'p2', 'p3', 'p4']) {
    make(run);
    keep(root, { phase: '03', run: run, cacheDir: cache });
  }
  assert.ok(
    existsSync(join(outside, 'evidence')),
    'a run name that is not a run id never becomes a path',
  );
});

test('the screenshot list is parsed strictly: 1 MB of hostile text is refused fast, and each shape error is named', (t) => {
  const raw = tempProject(t);
  mkdirSync(join(raw, 'shots'));
  const index = (v: unknown) =>
    writeFileSync(join(raw, 'shots/index.json'), typeof v === 'string' ? v : JSON.stringify(v));
  index([{ name: 'a', file: 'a.png', verdict: 'same' }]);
  assert.equal(readShots(raw).length, 1);
  const started = Date.now();
  index(`[${'{"name":"a"},'.repeat(1e6 / 13)}]`);
  assert.throws(() => readShots(raw), /larger than 256 KB/);
  index(`[${'['.repeat(100000)}`);
  assert.throws(() => readShots(raw), EvidenceError);
  assert.ok(Date.now() - started < 5000);
  for (const bad of [
    { a: 1 },
    [{ name: 'A b', file: 'A b.png', verdict: 'same' }],
    [{ name: 'a', file: 'b.png', verdict: 'same' }],
    [{ name: 'a', file: 'a.png', verdict: 'maybe' }],
    [{ name: 'a', file: 'a.png', verdict: 'same', diff: '../x' }],
  ]) {
    index(bad);
    assert.throws(() => readShots(raw), EvidenceError);
  }
  index([
    { name: 'a', file: 'a.png', verdict: 'same' },
    { name: 'a', file: 'a.png', verdict: 'same' },
  ]);
  assert.throws(() => readShots(raw), /two screenshots are both called a/);
});

// --- references and compare

test('references go in only when their hash matches the run that wrote them and the mode is the same', (t) => {
  const dir = tempProject(t);
  mkdirSync(join(dir, 'evidence'));
  writeFileSync(join(dir, 'evidence/s.step-1.screenshot.composer.png'), 'ref');
  const refs = {
    dir,
    record: {
      browser: { mode: 'container' },
      evidence: [
        {
          kind: 'screenshot',
          name: 'composer',
          scenario: 's',
          step: 'step-1',
          file: 's.step-1.screenshot.composer.png',
          sha256: sha('ref'),
        },
        {
          kind: 'screenshot',
          name: 'other',
          scenario: 't',
          step: 'step-1',
          file: 'none',
          sha256: '0',
        },
      ],
    },
  };
  assert.equal(
    copies(refs, { mode: 'container', scenario: 's', step: 'step-1' }, join(dir, 'in')),
    1,
  );
  assert.equal(readFileSync(join(dir, 'in/composer.png'), 'utf8'), 'ref');
  assert.equal(
    copies(null, { mode: 'container', scenario: 's', step: 'step-1' }, join(dir, 'x')),
    0,
  );
  assert.throws(
    () => copies(refs, { mode: 'host', scenario: 's', step: 'step-1' }, join(dir, 'y')),
    /never compared with each other/,
  );
  writeFileSync(join(dir, 'evidence/s.step-1.screenshot.composer.png'), 'changed after the run');
  assert.throws(
    () => copies(refs, { mode: 'container', scenario: 's', step: 'step-1' }, join(dir, 'z')),
    /no longer matches the hash in its record/,
  );
  rmSync(join(dir, 'evidence/s.step-1.screenshot.composer.png'));
  assert.throws(
    () => copies(refs, { mode: 'container', scenario: 's', step: 'step-1' }, join(dir, 'w')),
    /missing or no longer matches/,
  );
});

type Taken = readonly [name: string, verdict: string, hasDiff?: boolean];

const shotRun = (run: string, shots: readonly Taken[]): Run => {
  const evidence = shots.map(([name, verdict, diff]) => ({
    kind: 'screenshot',
    name,
    scenario: 's',
    step: 'step-1',
    file: `s.${name}.png`,
    verdict,
    ...(diff ? { diff: `s.diff.${name}.png` } : {}),
  }));
  const steps = [{ n: 1, ok: true }];
  return {
    record: {
      at: '',
      phase: '01',
      run,
      ref: 'head',
      role: 'x',
      commit: null,
      base: null,
      project: 'p',
      note: undefined,
      fingerprint: { before: null, after: null },
      seal: { start: { sealed: true, probe: null }, end: { sealed: true, reasons: [] } },
      sim: { before: '', after: '', signed: true },
      images: {},
      used: {},
      counts: true,
      why: [],
      scenarios: [{ name: 's', ok: true, steps, file: 's.json', def: '' }],
      evidence,
    },
    dir: '/x',
  };
};
const trio = (
  first: readonly Taken[],
  again: readonly Taken[],
  after: readonly Taken[],
): [Run, Run, Run] => [shotRun('b1', first), shotRun('b2', again), shotRun('a', after)];

test('compare: each screenshot is same, changed (with its difference image), new, gone or noisy, and a scenario takes the worst', () => {
  const runs = trio(
    [
      ['a', 'written'],
      ['b', 'written'],
      ['c', 'written'],
    ],
    [
      ['a', 'same'],
      ['b', 'same'],
      ['c', 'same'],
    ],
    [
      ['a', 'same'],
      ['b', 'changed', true],
      ['d', 'new'],
    ],
  );
  assert.deepEqual(compareScreens('s', runs), [
    { step: 'step-1', name: 'a', status: 'same' },
    {
      step: 'step-1',
      name: 'b',
      status: 'changed',
      diff: '.phaseproof/cache/sim/a/evidence/s.diff.b.png',
    },
    { step: 'step-1', name: 'd', status: 'new' },
    { step: 'step-1', name: 'c', status: 'gone' },
  ]);
  const r = compareScenario('s', runs, []);
  assert.equal(r.status, 'changed');
  assert.deepEqual(describe(r), [
    's: changed',
    's / a: same',
    's / b: changed  difference image: .phaseproof/cache/sim/a/evidence/s.diff.b.png',
    's / d: new',
    's / c: gone',
  ]);
  assert.equal(
    compareScenario('s', trio([['a', 'written']], [['a', 'same']], [['a', 'same']]), []).status,
    'unchanged',
  );
  const noisy = compareScenario(
    's',
    trio([['a', 'written']], [['a', 'changed']], [['a', 'same']]),
    [],
  );
  assert.equal(
    noisy.status,
    'noisy',
    'a screenshot that differs between two runs of the same before image is noisy',
  );
  assert.match(describe(noisy).join('\n'), /s \/ a: noisy {2}it differs between two runs/);
  assert.equal(judge([noisy], [], []).length, 1);
});

test('compare: a screenshot the second before run did not take or did not compare is noisy, and a compare-mode "written" is never "same"', () => {
  const status = (...taken: Parameters<typeof trio>) =>
    compareScreens('s', trio(...taken))[0]?.status;
  assert.equal(
    status([['a', 'written']], [], [['a', 'same']]),
    'noisy',
    'missing from the second before run',
  );
  assert.equal(
    status([['a', 'written']], [['a', 'written']], [['a', 'same']]),
    'noisy',
    'the second before run compared nothing',
  );
  assert.equal(status([['a', 'written']], [['a', 'new']], [['a', 'same']]), 'noisy');
  assert.equal(
    status([['a', 'written']], [['a', 'same']], [['a', 'written']]),
    'new',
    'the after run had no reference',
  );
  assert.equal(
    status([], [], [['a', 'new']]),
    'new',
    'a screen only the after run has is new, not noisy',
  );
  assert.equal(status([['a', 'written']], [['a', 'same']], [['a', 'same']]), 'same');
});

test('compare: a changed screen in a scenario not listed under Changes behaviour fails, a listed one that did not change fails, a listed one that did passes', () => {
  const changed = compareScenario(
    's',
    trio([['a', 'written']], [['a', 'same']], [['a', 'changed', true]]),
    [],
  );
  const same = compareScenario('s', trio([['a', 'written']], [['a', 'same']], [['a', 'same']]), []);
  assert.match(
    judge([changed], [], []).join(),
    /s changed, and \*\*Changes behaviour:\*\* in the scope does not list it/,
  );
  assert.deepEqual(judge([changed], ['s'], []), []);
  assert.match(
    judge([same], ['s'], []).join(),
    /listed under \*\*Changes behaviour:\*\* and did not change/,
  );
});

test('compare end to end on the fake: the first before run writes the references, the second and the after run are compared with them, one screenshot changes in the after run', async (t) => {
  const rig = await rigOf(t, { scope: '**Changes behaviour:** shots\n' });
  const box = browserFake(rig, {
    output: (b) => {
      const mode = must(/PP_MODE=(\w+)/.exec(b.args.join(' ')))[1];
      const head = rig.created === 3;
      const verdict = (n: string) =>
        mode === 'write'
          ? 'written'
          : !b.refs.includes(`${n}.png`)
            ? 'new'
            : head && n === 'composer'
              ? 'changed'
              : 'same';
      return output(
        ['composer', 'heading'].map((name) => ({
          name,
          file: `${name}.png`,
          verdict: verdict(name),
          ...(verdict(name) === 'changed' ? { diff: `${name}.diff.png` } : {}),
        })),
      );
    },
  });
  const r = await rig.bench.cliAsync(rig.root, 'sim', 'compare');
  assert.equal(r.code, 0, r.err + r.out);
  assert.match(
    r.out,
    /shots \/ composer: changed {2}difference image: \.phaseproof\/cache\/sim\/phase-01-after-[0-9a-f]+\/evidence\/shots\.step-1\.diff\.composer\.png/,
  );
  assert.match(r.out, /shots \/ heading: same/);
  assert.equal(
    box.refs.join(),
    'composer.png,heading.png',
    'the references went in by docker cp before the container started',
  );
  const runs = record(rig.root);
  assert.equal(runs.length, 3);
  const verdicts = (x: (typeof runs)[number]) =>
    must(x.evidence)
      .filter((e) => e.kind === 'screenshot')
      .map((e) => e.verdict)
      .join();
  assert.deepEqual(
    runs
      .filter((x) => x.role === 'before')
      .map(verdicts)
      .sort(),
    ['same,same', 'written,written'],
  );
  assert.equal(verdicts(must(runs.find((x) => x.role === 'after'))), 'changed,same');
});

// --- the seal check covers the browser container, as docker created it

type Mutate = (container: Container) => unknown;

const sealed = (mutate?: Mutate) => {
  const c = parsed(readFileSync(FIXTURE, 'utf8'), isContainer);
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-bseal-')));
  mkdirSync(join(folder, 'sim/browser'), { recursive: true });
  setField(first(c.Mounts), 'Source', join(folder, 'sim/browser'));
  mutate?.(c);
  const network = {
    Internal: true,
    Labels: { 'com.docker.compose.project': 'pp-sim-0281ab21' },
    Containers: {},
  };
  const r = judgeSeal({
    containers: [c],
    network,
    project: 'pp-sim-0281ab21',
    door: doorSpec({ web: 3000 }),
    root: folder,
  });
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  return r;
};

test('the browser container as docker created it (recorded with docker inspect) is sealed, and each way of loosening it is not', () => {
  const r = sealed();
  assert.equal(r.sealed, true, r.reasons.map(reasonText).join('\n'));
  assert.deepEqual(
    r.containers.map((c) => [c.service, c.networks]),
    [['pp-sim-0281ab21-browser-0', ['pp-sim-0281ab21_sealed']]],
  );
  const refused = (mutate: Mutate, re: RegExp) => {
    const bad = sealed(mutate);
    assert.equal(bad.sealed, false);
    assert.match(bad.reasons.map(reasonText).join('\n'), re);
  };
  refused((c) => setField(c.HostConfig, 'IpcMode', 'host'), /IpcMode is "host"/);
  refused((c) => setField(c.HostConfig, 'NetworkMode', 'bridge'), /network mode "bridge"/);
  refused(
    (c) =>
      setField(c.HostConfig, 'PortBindings', { '9323/tcp': [{ HostIp: '', HostPort: '9323' }] }),
    /publishes port 9323/,
  );
  refused(
    (c) => setField(c.NetworkSettings.Networks, 'bridge', {}),
    /not to the sealed network alone/,
  );
  refused((c) => setField(c.HostConfig, 'Privileged', true), /privileged/);
});

test('the shipped chat example: its scenarios pass the checker, its browser test takes the four named screenshots, and its files pin the same Playwright as the template', () => {
  const root = fileURLToPath(new URL('../examples/chat', import.meta.url));
  const written: unknown = parseJson(readFileSync(join(root, 'sim/sim.json'), 'utf8'));
  assert.deepEqual(checkManifest(written), []);
  const manifest = loadManifest(root);
  assert.deepEqual(
    loadScenarios(root, manifest).map((s) => s.name),
    ['send-message-realtime', 'send-message'],
  );
  const spec = readFileSync(join(root, 'sim/browser/send-message.spec.mjs'), 'utf8');
  assert.deepEqual(
    [...spec.matchAll(/shot\([^,]+, '([a-z-]+)'/g)].map((m) => m[1]),
    ['heading', 'connected', 'composer', 'messages'],
  );
  checkFiles(root, textValue(manifest.browser?.playwright));
  for (const f of ['package.json', 'package-lock.json', 'playwright.config.mjs', 'shots.mjs'])
    assert.equal(
      lf(readFileSync(join(root, 'sim/browser', f), 'utf8')),
      lf(
        readFileSync(
          fileURLToPath(new URL(`../templates/sim-browser/${f}`, import.meta.url)),
          'utf8',
        ),
      ),
      `${f} is the template's`,
    );
});

// --- real signals, sent to the real command in a process group, as a terminal does

const CHILD = CLI_CHILD;
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return false;
  }
};
async function signalled(
  t: TestContext,
  rig: Rig,
  env: NodeJS.ProcessEnv,
  command = ['sim', 'run'],
) {
  const proc = spawn(process.execPath, [CHILD, rig.root, '100', '0', ...command], {
    cwd: rig.root,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => {
    try {
      process.kill(-must(proc.pid), 'SIGKILL');
    } catch (error) {
      // gone
      if (!(error instanceof Error)) throw error;
    }
  });
  const heard: { out: string[]; err: string[] } = { out: [], err: [] };
  proc.stdout.on('data', (d) => heard.out.push(String(d)));
  proc.stderr.on('data', (d) => heard.err.push(String(d)));
  const seen = {
    get out() {
      return heard.out.join('');
    },
    get err() {
      return heard.err.join('');
    },
  };
  const exited = new Promise((done) => proc.on('exit', (code, sig) => done({ code, sig })));
  return {
    proc,
    seen,
    exited,
    log: () =>
      existsSync(join(rig.root, 'docker.log'))
        ? readFileSync(join(rig.root, 'docker.log'), 'utf8')
        : '',
  };
}
const until = async (fn: () => boolean, child?: { readonly seen: unknown }) => {
  await waitFor(fn, 10000, 'the step').catch(() =>
    assert.fail(`timed out waiting: ${JSON.stringify(child?.seen)}`),
  );
};

test(
  'Ctrl-C while the browser container runs: exit 130, the container is removed, and nothing is started or printed after',
  { skip: POSIX },
  async (t) => {
    const rig = await rigOf(t);
    const child = await signalled(t, rig, { FAKE_BROWSER: 'container' });
    await until(() => /^start -a /m.test(child.log()), child);
    try {
      process.kill(-must(child.proc.pid), 'SIGINT');
    } catch (e) {
      assert.fail(`${e instanceof Error ? e.message : String(e)} ${JSON.stringify(child.seen)}`);
    }
    const exited = await child.exited;
    assert.deepEqual(exited, { code: 130, sig: null }, JSON.stringify(child.seen) + child.log());
    const calls = child.log().split('\n');
    const at = calls.findIndex((c) => /^rm -f -v .*(browser-0|id-browser)$/.test(c));
    assert.ok(at > calls.findIndex((c) => /^start -a /.test(c)), calls.join('\n'));
    assert.match(child.seen.err, /^interrupted: what was started has been removed\n$/);
    assert.doesNotMatch(child.seen.out, /sim run \(after\)/);
    assert.doesNotMatch(
      calls.join('\n'),
      /^cp pp-sim-[0-9a-f]+-browser-0:/m,
      'nothing is copied out after the signal',
    );
    const cache = join(rig.root, '.phaseproof/cache/sim');
    for (const run of existsSync(cache) ? readdirSync(cache) : []) {
      assert.ok(
        !existsSync(join(cache, run, 'evidence')),
        'no evidence of a run that never wrote a record',
      );
      assert.deepEqual(
        existsSync(join(cache, run, 'browser-raw'))
          ? readdirSync(join(cache, run, 'browser-raw'), {
              recursive: true,
              withFileTypes: true,
            }).filter((e) => e.isFile())
          : [],
        [],
        'nothing was copied out',
      );
    }
    assert.equal(
      existsSync(join(rig.root, '.phaseproof/runs/sim'))
        ? readdirSync(join(rig.root, '.phaseproof/runs/sim')).length
        : 0,
      0,
    );
  },
);

test(
  'Ctrl-C during sim pull-browser: the pull is stopped through the registry and the command exits 130',
  { skip: POSIX },
  async (t) => {
    const rig = await rigOf(t);
    const child = await signalled(t, rig, { FAKE_BROWSER: 'pull' }, ['sim', 'pull-browser']);
    await until(() => /^pull /m.test(child.log()), child);
    process.kill(-must(child.proc.pid), 'SIGINT');
    assert.deepEqual(await child.exited, { code: 130, sig: null });
    assert.match(child.log(), /^pull aborted$/m, 'the pull call was aborted');
    assert.match(child.seen.err, /^interrupted: what was started has been removed\n$/);
  },
);

test(
  'Ctrl-C while a host-mode browser runs: the command and everything it started is gone',
  { skip: POSIX },
  async (t) => {
    const script =
      "import { writeFileSync } from 'node:fs';\nwriteFileSync('host.pid', String(process.pid));\nsetInterval(() => {}, 1000);\n";
    const rig = await rigOf(t, {
      manifest: { browser: { ...BROWSER, mode: 'host', command: [process.execPath, 'host.mjs'] } },
      rig: { files: { ...TESTS, 'sim/browser/host.mjs': script } },
    });
    const child = await signalled(t, rig, { FAKE_BROWSER: 'host' });
    const pidFile = join(rig.root, 'sim/browser/host.pid');
    await until(() => existsSync(pidFile) && /\d/.test(readFileSync(pidFile, 'utf8')), child);
    const pid = Number(readFileSync(pidFile, 'utf8'));
    t.after(() => alive(pid) && process.kill(pid, 'SIGKILL'));
    process.kill(-must(child.proc.pid), 'SIGINT');
    assert.deepEqual(await child.exited, { code: 130, sig: null });
    await until(() => !alive(pid));
  },
);

test('the skill stops before the first pull, and the docs name the image, its size and where evidence is written', () => {
  const read = (rel: string) =>
    readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8').replace(
      /\r\n?/g,
      '\n',
    );
  const skill = read('skills/simulate/SKILL.md');
  assert.match(skill, /## Part 4 - browser evidence/);
  assert.match(
    skill,
    /Before the first pull, stop\.[^\n]*sim pull-browser --check[^\n]*not present[^\n]*image name and the size[^\n]*nothing has been pulled[^\n]*Continue only when the owner's own message says to pull it/,
  );
  assert.match(skill, /no fixed waits/);
  assert.match(read('agents/design-reviewer.md'), /look at the screenshots from the run too/);
  for (const file of ['docs/guide/simulate-a-system.md', 'PRIVACY.md'])
    assert.match(read(file), /mcr\.microsoft\.com\/playwright:v1\.65\.2-noble[\s\S]*1 GB/, file);
  assert.match(read('PRIVACY.md'), /cache\/sim\/<run>\/evidence\//);
  assert.match(
    read('docs/guide/simulate-a-system.md'),
    /on Windows[^\n]*without a shell[^\n]*node_modules\/@playwright\/test\/cli\.js[^\n]*only the direct child/,
  );
  assert.match(read('CHANGELOG.md'), /\n## 0\.18\.0 - 2026-12-19\n/);
});
