import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scenario, simRig } from './sim-run-fake.mjs';
import { useDocker } from './internals/lib/sim/docker.mjs';
import { onlineSetup } from './internals/lib/sim/online.mjs';
import { WARM_TRIES, runOnce, warmMocks } from './internals/lib/sim/session.mjs';

const MOCKS = { payments: { service: 'app', port: 8080, env: { app: 'PAYMENTS_URL' } }, mail: { service: 'app', port: 8081, env: { app: 'MAIL_URL' } } };
const HEAD = { ref: 'head', images: {}, names: [] };
const ASK = { kind: 'request', says: 'Ask.', method: 'GET', path: '/health' };
const reply = (stdout, status = 0) => ({ status, stdout, stderr: '' });
const isWarmUp = (args) => args.includes('%{time_total}');

// Puts `answer` in front of the fake docker for the warm-up requests only, and lists what was called, in order.
function watch(t, rig, answer, clears = true) {
  const seen = [];
  t.after(
    useDocker((args, options) => {
      if (isWarmUp(args)) {
        seen.push(`warm ${args.at(-1)}`);
        return answer(seen.length);
      }
      if (args.includes('DELETE')) {
        seen.push('journal cleared');
        if (!clears) return reply('', 1);
      }
      return rig.fn(args, options);
    }),
  );
  return seen;
}

const run = async (rig, extra = {}) => {
  const lines = [];
  const { record } = await runOnce(rig.root, { ...HEAD, ...extra }, (l) => lines.push(l));
  return { record, lines };
};
const rigWith = (t) => simRig(t, { scenarios: { a: scenario([ASK]), b: scenario([ASK]) }, manifest: { mocks: MOCKS } });

test('every mock is asked before the first scenario, and its journal is cleared after that', async (t) => {
  const rig = await rigWith(t);
  const seen = watch(t, rig, () => reply('0.012000'));
  const { record, lines } = await run(rig);
  assert.deepEqual(seen.slice(0, 3), ['warm http://localhost:8080/', 'warm http://localhost:8081/', 'journal cleared']);
  assert.equal(seen.filter((s) => s.startsWith('warm')).length, 2, 'once each for the whole run, not once a scenario');
  assert.equal(record.counts, true, record.why.join());
  assert.ok(!lines.some((l) => l.includes('still slow')));
});

test('an online run asks no mock: each passes what it is asked on to the real vendor', async (t) => {
  const rig = await rigWith(t);
  const env = { PAYMENTS_URL: 'http://host.docker.internal:4999', MAIL_URL: 'http://host.docker.internal:4998' };
  const online = await onlineSetup(rig.root, () => {}, { terminal: () => true, env, confirm: async () => true });
  const seen = watch(t, rig, () => reply('0.012000'));
  await run(rig, { online });
  assert.deepEqual(seen.filter((s) => s.startsWith('warm')), []);
});

test('a mock that stays slow gets one line, and the run goes on and can still count', async (t) => {
  const rig = await rigWith(t);
  const seen = watch(t, rig, () => reply('0.900000'));
  const { record, lines } = await run(rig);
  assert.equal(seen.filter((s) => s.startsWith('warm')).length, 2 * WARM_TRIES);
  assert.deepEqual(lines.filter((l) => l.includes('still slow')), ['payments', 'mail'].map((api) => `mock ${api}: still slow after 20 warm-up requests. The run goes on, and the first scenario may fail because of it`));
  assert.equal(record.counts, true, record.why.join());
  assert.equal(record.scenarios.every((s) => s.ok), true);
});

test('a mock is asked until curl reports an answer under 200 ms; a failure or no time is not one', async (t) => {
  const answers = [reply('0.000200', 7), reply('', 1), reply(''), reply('5.001000', 28), reply('0.200000'), reply('0.199000'), reply('0.001')];
  const asked = [];
  t.after(useDocker((args) => (asked.push(args), answers[asked.length - 1])));
  const lines = [];
  await warmMocks('.', { mocks: { payments: MOCKS.payments } }, ['compose', '-p', 'x'], (l) => lines.push(l));
  assert.equal(asked.length, 6);
  assert.deepEqual(asked[0], ['compose', '-p', 'x', 'exec', '-T', 'app', 'curl', '-s', '-o', '/dev/null', '-w', '%{time_total}', '--max-time', '5', 'http://localhost:8080/']);
  assert.deepEqual(lines, []);
});

test('a journal that could not be cleared is said, since the warm-up is in it', async (t) => {
  const rig = await rigWith(t);
  watch(t, rig, () => reply('0.012000'), false);
  const { lines } = await run(rig);
  assert.ok(lines.includes('mock payments: its list of calls could not be cleared, so a may count earlier ones'), lines.join('\n'));
});

test('Ctrl-C during the warm-up stops asking and cleans up', async (t) => {
  const rig = await rigWith(t);
  const exit = process.exit;
  let code = null;
  let asked = 0;
  // Here the run goes on once exit has returned, so the requests are counted at that moment.
  process.exit = (c) => {
    code = c;
    asked = seen.filter((s) => s.startsWith('warm')).length;
  };
  t.after(() => (process.exit = exit));
  const seen = watch(t, rig, () => {
    if (code === null && seen.length === 2) process.emit('SIGINT', 'SIGINT');
    return reply('0.900000');
  });
  await run(rig);
  assert.equal(code, 130);
  assert.equal(asked, 2, 'no request after the signal');
});

test('a simulation with no mocks asks nothing', async (t) => {
  t.after(useDocker(() => assert.fail('docker was called')));
  await warmMocks('.', {}, [], () => assert.fail('a line was printed'));
});
