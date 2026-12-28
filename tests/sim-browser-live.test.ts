// Real Docker and the real browser image, opt-in like sim-docker-run.test.ts: PHASEPROOF_DOCKER_TESTS=1, and the image already pulled
// (phaseproof sim pull-browser). CI never pulls it, so there this file skips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clean, prepare } from './e2e/prepare-example.mjs';
import { imageRef } from '../src/sim';
import { parsed } from './helpers';
import { isBoolean, isText, listOfKind, must, shape } from './guards';

const isRecorded = shape({
  run: isText,
  counts: isBoolean,
  browser: shape({ sealed: isBoolean }),
  seal: shape({ end: shape({ sealed: isBoolean }) }),
  evidence: listOfKind(shape({ kind: isText, name: isText, file: isText, sha256: isText })),
});

const SCRIPT = fileURLToPath(new URL('../scripts/phaseproof.mjs', import.meta.url));
const docker = (...args: string[]) =>
  spawnSync('docker', args, { encoding: 'utf8', timeout: 30000 });
const skip =
  process.env['PHASEPROOF_DOCKER_TESTS'] !== '1'
    ? 'set PHASEPROOF_DOCKER_TESTS=1 to run the real-Docker checks'
    : docker('version', '--format', '{{.Server.Version}}').status !== 0
      ? 'Docker is not installed or its daemon is not answering'
      : docker('image', 'inspect', imageRef('1.65.2')).status !== 0
        ? 'the browser image is not pulled (phaseproof sim pull-browser)'
        : false;
if (skip) console.log(`# sim-browser-live: skipped, ${skip}`);

test(
  'chat: sim run send-message leaves one video over 10 KB and four screenshots, listed with their hashes, from a sealed browser',
  { skip, timeout: 900000 },
  (t) => {
    const dir = prepare('chat');
    t.after(() => {
      spawnSync(process.execPath, [SCRIPT, 'sim', 'down'], { cwd: dir });
      clean(dir);
    });
    const r = spawnSync(process.execPath, [SCRIPT, 'sim', 'run', 'send-message'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 800000,
    });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const runs = join(dir, '.phaseproof/runs/sim');
    const record = parsed(readFileSync(join(runs, must(readdirSync(runs)[0])), 'utf8'), isRecorded);
    const folder = join(dir, '.phaseproof/cache/sim', record.run, 'evidence');
    const files = readdirSync(folder);
    assert.deepEqual(
      [
        files.filter((f) => f.endsWith('.webm')).length,
        files.filter((f) => f.endsWith('.png')).length,
      ],
      [1, 4],
    );
    assert.ok(
      statSync(join(folder, must(files.find((f) => f.endsWith('.webm'))))).size > 10 * 1024,
    );
    assert.equal(record.evidence.length, 5);
    for (const e of record.evidence)
      assert.equal(
        createHash('sha256')
          .update(readFileSync(join(folder, e.file)))
          .digest('hex'),
        e.sha256,
      );
    assert.deepEqual(
      record.evidence
        .filter((e) => e.kind === 'screenshot')
        .map((e) => e.name)
        .sort(),
      ['composer', 'connected', 'heading', 'messages'],
    );
    assert.deepEqual(
      [record.browser.sealed, record.seal.end.sealed, record.counts],
      [true, true, true],
    );
    assert.equal(
      spawnSync('git', ['status', '--porcelain', '--', '.phaseproof/cache'], {
        cwd: dir,
        encoding: 'utf8',
      }).stdout.trim(),
      '',
    );
  },
);
