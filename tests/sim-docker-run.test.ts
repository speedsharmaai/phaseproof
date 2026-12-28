import { waitFor, parsed, isList } from './helpers';
// Real Docker, opt-in like sim-docker.test.ts: PHASEPROOF_DOCKER_TESTS=1. The Ubuntu CI job runs the RabbitMQ template against a bare
// container and `sim run order-placed` on the orders example. The full compare (three stacks) is local-only: tests/e2e/compare-timing.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clean, prepare } from './e2e/prepare-example.mjs';
import { benchOf } from './bench';
import { playScenario } from './sim-calls';
import { checkScenario } from '../src/sim';
import { projectName } from '../src/sim/io';
import { first, dig, checked, listOfKind, shape, optional } from './guards';
import { isRecord, textValue } from '../src/kernel';
const isScenario = shape({
  steps: listOfKind(isRecord),
  cleanup: optional(listOfKind(isRecord)),
});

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
if (skip) console.log(`# sim-docker-run: skipped, ${skip}`);
console.log(
  '# sim-docker-run: the compare of three simulations is local-only, because it builds and starts three stacks (about 2.5 minutes with images pulled); run node tests/e2e/compare-timing.ts',
);

const docker = (...args: string[]) =>
  spawnSync('docker', args, { encoding: 'utf8', timeout: 600000 });

test(
  'the RabbitMQ template publishes and reads back one message in a bare RabbitMQ container',
  { skip, timeout: 900000 },
  async (t) => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-rabbit-')));
    const project = projectName(dir);
    const file = join(dir, 'compose.yml');
    writeFileSync(
      file,
      'services:\n  rabbitmq:\n    image: rabbitmq:4.3.8-alpine\n    user: rabbitmq\n',
    );
    t.after(() => {
      docker('compose', '-p', project, '-f', file, 'down', '-v', '--remove-orphans');
      rmSync(dir, { recursive: true, force: true });
    });
    assert.equal(
      docker('compose', '-p', project, '--project-directory', dir, '-f', file, 'up', '-d').status,
      0,
    );
    const answers = () =>
      docker(
        'compose',
        '-p',
        project,
        '-f',
        file,
        'exec',
        '-T',
        'rabbitmq',
        'rabbitmq-diagnostics',
        '-q',
        'ping',
      ).status === 0;
    await waitFor(answers, 120_000, 'rabbitmq answering');
    const scenario = parsed(
      readFileSync(
        fileURLToPath(new URL('../templates/scenarios/rabbitmq-roundtrip.json', import.meta.url)),
        'utf8',
      ),
      isScenario,
    );
    assert.deepEqual(
      checkScenario(scenario, {
        door: {},
        mocks: {},
        services: { rabbitmq: {} },
        browser: undefined,
      }),
      [],
    );
    const lines: string[] = [];
    const result = await playScenario(
      {
        bench: benchOf(),
        root: dir,
        manifest: { mocks: {} },
        file,
        door: {},
        secrets: [],
        dir: join(dir, 'cache'),
      },
      'rabbitmq-roundtrip',
      scenario,
      (l) => lines.push(l),
    );
    assert.equal(result.ok, true, lines.join('\n'));
  },
);

test(
  'orders: sim run order-placed prints 6 steps, keeps the outbound message in cache/, and records equal fingerprints and two seals',
  { skip, timeout: 1800000 },
  (t) => {
    const dir = prepare('orders');
    t.after(() => {
      spawnSync(process.execPath, [SCRIPT, 'sim', 'down'], { cwd: dir });
      clean(dir);
    });
    const run = spawnSync(process.execPath, [SCRIPT, 'sim', 'run', 'order-placed'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 1500000,
    });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.equal(
      run.stdout.split('\n').filter((l) => /^ {2}ok {3}step \d\./.test(l)).length,
      6,
      run.stdout,
    );
    assert.match(run.stdout, /sealed at the start, sealed at the end/);
    const records = readdirSync(join(dir, '.phaseproof/runs/sim'));
    assert.equal(records.length, 1);
    const text = readFileSync(join(dir, '.phaseproof/runs/sim', first(records)), 'utf8');
    const record = parsed(text, isRecord);
    assert.equal(record['counts'], true, checked(record['why'], isList).join());
    const fingerprint = checked(record['fingerprint'], isRecord);
    assert.equal(fingerprint['before'], fingerprint['after']);
    assert.deepEqual(
      [dig(record, 'seal', 'start', 'sealed'), dig(record, 'seal', 'end', 'sealed')],
      [true, true],
    );
    assert.match(textValue(dig(record, 'images', 'app', 'id')), /^sha256:[0-9a-f]{64}$/);
    const cache = join(dir, '.phaseproof/cache/sim', textValue(record['run']), 'order-placed');
    const placed = parsed(readFileSync(join(cache, 'step-1.json'), 'utf8'), isRecord);
    const message = parsed(readFileSync(join(cache, 'step-3.json'), 'utf8'), isRecord);
    const orderId = textValue(dig(placed, 'seen', 'json', 'id'));
    assert.equal(dig(message, 'seen', 'value', 'orderId'), orderId);
    assert.ok(!text.includes(orderId), 'the record holds no body, so not the order id either');
  },
);
