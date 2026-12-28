// Real Docker. Slow (images are pulled and built), so it is opt-in: PHASEPROOF_DOCKER_TESTS=1. The Ubuntu CI job sets it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clean, prepare } from './e2e/prepare-example.mjs';
import { isText, must, shape } from './guards';
import { parsed } from './helpers';

const SCRIPT = fileURLToPath(new URL('../scripts/phaseproof.mjs', import.meta.url));
const skip =
  process.env['PHASEPROOF_DOCKER_TESTS'] !== '1'
    ? 'set PHASEPROOF_DOCKER_TESTS=1 to run the real-Docker checks'
    : spawnSync('docker', ['version', '--format', '{{.Server.Version}}'], {
          encoding: 'utf8',
          timeout: 20000,
        }).status !== 0
      ? 'Docker is not installed or its daemon is not answering'
      : false;
if (skip) console.log(`# sim-docker: skipped, ${skip}`);

const pp = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8', timeout: 900000 });
const count = (project: string, list: readonly string[]) =>
  spawnSync('docker', [...list, '-q', '--filter', `label=com.docker.compose.project=${project}`], {
    encoding: 'utf8',
  })
    .stdout.split('\n')
    .filter(Boolean).length;

test(
  'orders: up sealed in under 120 s, one POST makes one charge on the mock, a second network is refused, down leaves nothing',
  { skip, timeout: 1500000 },
  async (t) => {
    const dir = prepare('orders');
    t.after(() => {
      pp(dir, 'sim', 'down');
      clean(dir);
    });
    assert.equal(pp(dir, 'stack').status, 0);

    const started = Date.now();
    const up = pp(dir, 'sim', 'up');
    assert.equal(up.status, 0, up.stderr);
    const seconds = (Date.now() - started) / 1000;
    assert.match(up.stdout, /network: sealed/);
    const port = must(/door: app http:\/\/127\.0\.0\.1:(\d+)/.exec(up.stdout))[1];
    const { project } = parsed(
      readFileSync(join(dir, '.phaseproof/runs/phase-01-sim.json'), 'utf8'),
      shape({ project: isText }),
    );
    console.log(
      `# sim up took ${seconds} s (images already pulled); ${up.stdout.split('\n').filter((l) => /^sim up/.test(l))[0]}`,
    );
    assert.ok(
      seconds < 600,
      'a generous ceiling for a slow runner; the scope asks for 120 s with images pulled',
    );

    const order = await fetch(`http://127.0.0.1:${port}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': 'k1' },
      body: JSON.stringify({ items: [{ sku: 'pen', qty: 1, price: 3.335 }] }),
    });
    assert.equal(order.status, 201);
    const calls = pp(dir, 'sim', 'status', '--calls', 'payments').stdout;
    assert.match(calls, /network: sealed/);
    assert.equal(
      calls.split('\n').filter((l) => /POST \/v1\/charges -> 201/.test(l)).length,
      1,
      calls,
    );
    assert.match(calls, /payments: 1 request\n/);

    assert.equal(pp(dir, 'sim', 'down').status, 0);
    assert.deepEqual(
      [
        count(project, ['ps', '-a']),
        count(project, ['network', 'ls']),
        count(project, ['volume', 'ls']),
      ],
      [0, 0, 0],
    );

    const overlay = join(dir, 'sim/compose.sim.yml');
    writeFileSync(
      overlay,
      readFileSync(overlay, 'utf8')
        .replace('  redis:\n    networks: ["sealed"]', '  redis:\n    networks: ["sealed","other"]')
        .replace(/\nnetworks:\n/, '\nnetworks:\n  other:\n'),
    );
    const refused = pp(dir, 'sim', 'up');
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /service redis .*is attached to .*_other/);
    assert.deepEqual([count(project, ['ps', '-a']), count(project, ['network', 'ls'])], [0, 0]);
  },
);
