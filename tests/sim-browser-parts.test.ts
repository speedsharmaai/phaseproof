import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempProject } from './helpers';
import { imageRef, browserSpec, usesBrowser, lastChars, mountProblem } from '../src/sim';
import { isPinned, pinnedOf } from '../src/sim/browser/spec';
import { referencesFor, runBrowser, type BrowserContext } from '../src/sim/io';
import { inContainer, onHost } from '../src/sim/io/browser/container';
import { textValue } from '../src/kernel';
import { machineWith } from './sim-calls';

test('the image is named by tag and digest, and only for a pinned release', () => {
  assert.match(
    imageRef('1.65.2'),
    /^mcr\.microsoft\.com\/playwright:v1\.65\.2-noble@sha256:[0-9a-f]{64}$/,
  );
  assert.equal(isPinned('1.65.2'), true);
  assert.equal(isPinned('constructor'), false);
  assert.throws(() => pinnedOf('1.0.0'), TypeError);
});

test('the browser section gets its defaults, and a manifest without one has no spec', () => {
  assert.equal(browserSpec({}), null);
  const spec = browserSpec({ browser: { playwright: '1.65.2', app: { service: 'web', port: 1 } } });
  assert.deepEqual([spec?.mode, spec?.first, spec?.seconds], ['container', 'desktop', 180]);
  assert.equal(usesBrowser([{ scenario: { steps: [], cleanup: [{ kind: 'browser' }] } }]), true);
  assert.equal(usesBrowser([{ scenario: { steps: [{ kind: 'run' }] } }]), false);
});

test('a long log keeps its end, with secrets hidden before the cut', () => {
  const hide = (text: string) => text.replaceAll('SECRET', '######');
  assert.equal(lastChars(hide, 'aaSECRETbb', 5), '###bb');
  assert.equal(lastChars(undefined, 'short', 10), 'short');
});

test('the browser container may mount the test files read-only and nothing else', () => {
  const mount = { Type: 'bind', Destination: '/work/tests', RW: false };
  assert.equal(mountProblem({ Mounts: [mount] }), null);
  assert.match(textValue(mountProblem({ Mounts: [{ ...mount, RW: true }] })), /read-only/);
  assert.match(textValue(mountProblem({ Mounts: [mount, mount] })), /has 2$/);
  assert.match(textValue(mountProblem({})), /has 0$/);
  assert.match(textValue(mountProblem({ Mounts: mount })), /exactly one mount/);
});

const earlier = (t: TestContext, patch = {}) => {
  const root = tempProject(t);
  mkdirSync(join(root, 'evidence'));
  writeFileSync(join(root, 'evidence/a.png'), 'png');
  const entry = {
    kind: 'screenshot',
    scenario: 's',
    step: 'step-1',
    name: 'home',
    file: 'a.png',
    sha256: createHash('sha256').update('png').digest('hex'),
    ...patch,
  };
  return {
    into: join(root, 'into'),
    refs: {
      dir: root,
      record: { browser: { mode: 'container' }, evidence: [{ kind: 'video' }, entry] },
    },
  };
};
const WANTED = { mode: 'container', scenario: 's', step: 'step-1' };

test('a reference is copied only when its hash and the mode still match', (t) => {
  const good = earlier(t);
  assert.equal(referencesFor(good.refs, WANTED, good.into), 1);
  assert.equal(readFileSync(join(good.into, 'home.png'), 'utf8'), 'png');
  assert.equal(referencesFor(null, WANTED, good.into), 0);
  const changed = earlier(t, { sha256: 'x' });
  assert.throws(() => referencesFor(changed.refs, WANTED, changed.into), /changed after that run/);
  assert.throws(
    () => referencesFor(good.refs, { ...WANTED, mode: 'host' }, good.into),
    /made in container mode and this run is host/,
  );
  const empty = { ...good.refs, record: { browser: { mode: 'container' }, evidence: [null] } };
  assert.throws(() => referencesFor(empty, WANTED, good.into), TypeError);
  const nameless = earlier(t, { file: 7 });
  assert.throws(() => referencesFor(nameless.refs, WANTED, nameless.into), TypeError);
});

const boxMachine = (root: string, calls: (string | undefined)[], fail?: string) =>
  machineWith(root, {
    sync: (args) => {
      calls.push(args[0]);
      return { status: args[0] === fail ? 1 : 0, stdout: '', stderr: 'no' };
    },
    run: async () => ({ status: 0, stdout: '', stderr: '' }),
  });

test('the container is removed whatever fails, and a comma in the path is refused before any call', async (t) => {
  const calls: (string | undefined)[] = [];
  const launch = {
    listed: {},
    raw: 'raw',
    env: {},
    seconds: 1,
    image: { id: 'i', ref: 'r', name: 'n' },
    run: 0,
    refsIn: null,
  };
  await assert.rejects(
    inContainer({ ...launch, machine: boxMachine(tempProject(t), calls, 'create') }),
    /docker create did not finish \(exit 1\): no/,
  );
  assert.deepEqual(calls, ['create', 'rm']);
  calls.splice(0);
  const comma = join(tempProject(t), 'a,b');
  mkdirSync(comma);
  await assert.rejects(inContainer({ ...launch, machine: boxMachine(comma, calls) }), /comma/);
  assert.deepEqual(calls, []);
});

test('host mode runs the command in sim/browser/ with the output folder of the step', async (t) => {
  const root = tempProject(t);
  mkdirSync(join(root, 'sim/browser'), { recursive: true });
  const launch = {
    machine: boxMachine(root, []),
    listed: {},
    raw: 'here',
    env: { PP_TEST: 'a' },
    seconds: 30,
  };
  const ran = await onHost(launch, [
    process.execPath,
    '-e',
    'console.log(process.env.PP_OUT, process.env.PP_TEST)',
  ]);
  assert.equal(ran.status, 0);
  assert.match(ran.log, /here a/);
  await assert.rejects(onHost(launch, undefined), TypeError);
});

test('what the browser left is kept also when the test then fails', async (t) => {
  const root = tempProject(t);
  mkdirSync(join(root, 'sim/browser'), { recursive: true });
  writeFileSync(join(root, 'sim/browser/a.spec.mjs'), '');
  const kept: unknown[] = [];
  const context: BrowserContext = {
    machine: boxMachine(root, []),
    dir: join(root, 'run'),
    door: { web: 1 },
    listed: {},
    image: null,
    spec: {
      mode: 'host',
      version: '1.65.2',
      app: { service: 'web', port: 1 },
      viewports: {},
      first: 'd',
      seconds: 30,
      command: [process.execPath, '-e', 'process.exit(3)'],
    },
    at: { scenario: 's', label: 'step-1' },
    nextRun: () => 0,
    keep: (entries) => kept.push(entries),
  };
  await assert.rejects(runBrowser(context, { test: 'a.spec.mjs' }), /exit 3/);
  assert.equal(kept.length, 1);
  await assert.rejects(runBrowser(context, { test: 'none.mjs' }), /was not found/);
  await assert.rejects(
    runBrowser({ ...context, door: {} }, { test: 'a.spec.mjs' }),
    /not listed under door/,
  );
});
