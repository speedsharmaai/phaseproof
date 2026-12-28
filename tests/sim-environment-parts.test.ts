import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { chmodSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { put, tempProject, waitFor } from './helpers';
import { createDocker, createStopper, runProgram } from '../src/sim/io';
import { tail } from '../src/sim';
import type { FakeDocker } from '../src/sim';
import type { StopPhase } from '../src/sim/io';

const node = (code: string, options: Parameters<typeof runProgram>[2] = {}) =>
  runProgram(process.execPath, ['-e', code], options);
const POSIX = process.platform === 'win32' && 'signals and process groups are POSIX';

// A stopper whose exit only notes the code, and a signal sent to its own listener.
const stopped = (t: TestContext) => {
  const ended = new EventEmitter();
  const exit = once(ended, 'code').then(([code]): unknown => code);
  const stopper = createStopper((code) => ended.emit('code', code));
  const said: string[] = [];
  t.mock.method(process.stderr, 'write', (text: string) => {
    said.push(String(text));
    return true;
  });
  return { stopper, exit, said };
};

test('the cleanup runs keys first and worktree last, waits for calls in flight, and sweeps the teardown twice', async (t) => {
  const { stopper, exit, said } = stopped(t);
  const ran: string[] = [];
  const call = new EventEmitter();
  void stopper.track(once(call, 'answer').then(() => ran.push('call over')));
  for (const phase of [
    'worktree',
    'teardown',
    'stamp',
    'faults',
    'abort',
    'keys',
  ] satisfies StopPhase[]) {
    stopper.on(phase, () => {
      ran.push(phase);
    });
  }
  stopper.on('keys', () => {
    throw new Error('a step that breaks does not stop the next');
  });
  stopper.on('keys', () => ran.push('keys again'));
  setImmediate(() => call.emit('answer'));
  process.emit('SIGTERM', 'SIGTERM');
  process.emit('SIGTERM', 'SIGTERM');
  assert.equal(await exit, 143);
  assert.deepEqual(ran, [
    'keys',
    'keys again',
    'abort',
    'call over',
    'faults',
    'stamp',
    'teardown',
    'teardown',
    'worktree',
  ]);
  assert.deepEqual(said, ['interrupted: what was started has been removed\n']);
  assert.equal(stopper.signal().aborted, true);
  assert.equal(stopper.isSpent(), true);
});

test('the message counts what the second teardown could not remove, and a step that breaks there counts one', async (t) => {
  const { stopper, exit, said } = stopped(t);
  stopper.on('teardown', () => 2);
  const sweeps: string[] = [];
  stopper.on('teardown', () => {
    sweeps.push('swept');
    if (sweeps.length === 2) throw new Error('docker is gone');
  });
  process.emit('SIGINT', 'SIGINT');
  assert.equal(await exit, 130);
  assert.match(
    said.join(''),
    /^interrupted: 3 containers of the simulation could not be removed\. Run phaseproof sim down/,
  );
});

test('a closed terminal (SIGHUP) says nothing', async (t) => {
  const { stopper, exit, said } = stopped(t);
  stopper.on('keys', () => {});
  process.emit('SIGHUP', 'SIGHUP');
  assert.equal(await exit, 129);
  assert.deepEqual(said, []);
});

test('the main path waits while the cleanup runs', async (t) => {
  const { stopper, exit } = stopped(t);
  const went: string[] = [];
  const door = new EventEmitter();
  stopper.on('keys', () => once(door, 'release'));
  process.emit('SIGINT', 'SIGINT');
  const main = stopper.settle(1).then(() => went.push('main'));
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(went, []);
  assert.equal(stopper.isStopping(), true);
  door.emit('release');
  await exit;
  await main;
  assert.deepEqual(went, ['main']);
});

test('a step taken back leaves no listener, and one still registered keeps it', async () => {
  const count = () => process.listeners('SIGINT').length;
  const before = count();
  const stopper = createStopper(() => {});
  const first = stopper.on('keys', () => {});
  const second = stopper.on('abort', () => {});
  assert.equal(count(), before + 1);
  first();
  await new Promise((done) => setImmediate(done));
  assert.equal(count(), before + 1);
  second();
  assert.equal(count(), before + 1, 'not at once');
  await new Promise((done) => setImmediate(done));
  assert.equal(count(), before);
});

test('a program that ends by itself is read to the end', async () => {
  const result = await node(
    'process.stdout.write("out"); process.stderr.write("err"); process.exit(3)',
  );
  assert.deepEqual(result, { status: 3, stdout: 'out', stderr: 'err' });
});

test('too much output or too long a run stops the program and says why', async () => {
  const forever = 'setInterval(() => process.stdout.write("x".repeat(1000)), 5)';
  assert.equal((await node(forever, { maxBytes: 100 })).cut, 'too-large');
  assert.equal((await node('setInterval(() => {}, 50)', { timeoutMs: 100 })).cut, 'timeout');
});

test('an abort stops a program that ignores the polite signal', { skip: POSIX }, async (t) => {
  const stop = new AbortController();
  const up = join(tempProject(t), 'up');
  const stubborn = `process.on("SIGTERM", () => {}); process.stdout.write("up", () => require("fs").writeFileSync(${JSON.stringify(up)}, "")); setInterval(() => {}, 50)`;
  const running = node(stubborn, { signal: stop.signal });
  await waitFor(() => existsSync(up), 10000, 'the program writing');
  stop.abort();
  const result = await running;
  assert.equal(result.stdout, 'up');
  assert.equal(result.cut, undefined);
  assert.notEqual(result.status, 0);
});

test('a program that cannot start answers 1 with the reason', async () => {
  const result = await runProgram(join('no', 'such', 'program'), [], {});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ENOENT/);
});

test('the client calls the fake in place of docker, and its long calls are waited for', async () => {
  const stopper = createStopper(() => {});
  const seen: string[] = [];
  const fake: FakeDocker = {
    sync: (args) => (seen.push(args.join(' ')), { status: 0, stdout: 'now', stderr: '' }),
    run: async (args, options) => (
      seen.push(`${args.join(' ')} ${options.timeoutMs}`),
      { status: 0, stdout: 'later', stderr: '' }
    ),
  };
  const docker = createDocker({ root: '.', stopper, fake });
  assert.equal(docker.program(), 'docker');
  assert.equal(docker.sync(['ps']).stdout, 'now');
  assert.equal((await docker.run(['pull', 'x'], { timeoutMs: 5 })).stdout, 'later');
  assert.deepEqual(seen, ['ps', 'pull x 5']);
});

test(
  'the pinned program is the one that runs, and a .cmd file is refused',
  { skip: POSIX },
  async (t) => {
    const root = tempProject(t);
    const program = put(
      root,
      'docker-here',
      `#!${process.execPath}\nconsole.log(process.argv.slice(2).join(' '))\n`,
    );
    chmodSync(program, 0o755);
    const docker = createDocker({ root, stopper: createStopper(() => {}), pinned: program });
    assert.equal(docker.sync(['ps', '-a']).stdout, 'ps -a\n');
    assert.equal((await docker.run(['info'])).stdout, 'info\n');
    const wrong = createDocker({
      root,
      stopper: createStopper(() => {}),
      pinned: 'C:\\docker.cmd',
    });
    assert.throws(() => wrong.sync(['ps']), /is a \.cmd or \.bat file/);
  },
);

test('the end of a long text', () => {
  assert.equal(tail('a\nb\nc\n', 2), 'b\nc');
  assert.equal(tail('  one  '), 'one');
});
