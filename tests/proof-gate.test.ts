import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { decide } from './gate-calls';
import { judgeProof, proofFile } from '../src/proof/io/record';
import { fingerprintOf } from './gate-calls';
import { simHash } from '../src/phase';
import { sha256 } from '../src/kernel';
import {
  PASS,
  approvedProject,
  cli,
  commitAll,
  git,
  gitProject,
  put,
  waitFor,
  isList,
  parsed,
} from './helpers';
import { PROOF, ask, proof, proofRig } from './proof-rig';
import { CLI_CHILD } from './places';
import { isRecord, setField, textValue } from '../src/kernel';
import type { RigOptions } from './sim-run-fake';
import { checked, dig, isText, mapOfKind, shape, without } from './guards';

const review = (root: string) => put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
// The hook records what a saved review saw; a test says so itself by writing the review again after an edit.
const gate = (root: string) => {
  review(root);
  return cli(root, 'gate', '01');
};
const read = (root: string) => parsed(readFileSync(proofFile(root, '01'), 'utf8'), isRecord);
type Change = (record: Readonly<Record<string, unknown>>) => object;
const rewrite = (root: string, change: Change) =>
  writeFileSync(proofFile(root, '01'), JSON.stringify(change(read(root))));
const statusLine = (root: string) => /proof\s+(.+)/.exec(cli(root, 'status').out)?.[1];
const proven = async (t: TestContext, extra: Parameters<typeof proofRig>[1] = {}) => {
  const rig = await proofRig(t, extra);
  const r = await proof(rig);
  assert.equal(r.code, 0, r.err + r.out);
  return rig;
};

test('required and missing refuses; a passing, sealed and fresh proof allows; writing the report is not changed code', async (t) => {
  const rig = await proofRig(t);
  const missing = gate(rig.root);
  assert.equal(missing.code, 1);
  assert.match(missing.err, /there is no proof run for phase 01\. Run phaseproof proof/);
  assert.equal(statusLine(rig.root), 'not run');
  review(rig.root);
  assert.equal((await proof(rig)).code, 0);
  assert.ok(existsSync(join(rig.root, '.phaseproof/proof/phase-01/index.html')));
  assert.equal(statusLine(rig.root), 'passed');
  const passed = gate(rig.root);
  assert.equal(passed.code, 0, passed.err);
  assert.match(passed.out, /gate: PASS/);
  assert.equal(
    rig.bench.cli(rig.root, 'gate', '1').code,
    0,
    'the phase spelled "1" is the same phase',
  );

  const record = read(rig.root);
  assert.deepEqual(
    [
      record['result'],
      record['sealed'],
      checked(record['runs'], isList).length,
      record['problems'],
    ],
    ['pass', { containers: true, browser: null }, 3, []],
  );
  assert.match(textValue(record['fingerprint']), /^[0-9a-f]{64}$/);
  const approval = parsed(
    readFileSync(join(rig.root, '.phaseproof/approvals/phase-01.json'), 'utf8'),
    shape({ proof: shape({ files: mapOfKind(isText) }) }),
  );
  assert.equal(record['sim'], simHash(approval.proof.files));
  assert.ok(
    dig(record, 'images', 'after', 'app', 'id') &&
      textValue(dig(record, 'images', 'before', 'app', 'how')).startsWith(
        'built here from the base commit',
      ),
  );
});

test('a one-line code edit after the run refuses with "code changed after the proof run"', async (t) => {
  const rig = await proven(t);
  put(rig.root, 'src/a.js', 'two\n');
  const r = gate(rig.root);
  assert.equal(r.code, 1);
  assert.match(r.err, /code changed after the proof run/);
  assert.equal(statusLine(rig.root), 'stale');
  put(rig.root, 'src/a.js', 'one\n');
  assert.equal(gate(rig.root).code, 0, 'the same code as the run saw is proven again');
});

test('adding and committing a new file that the run already saw does not change its fingerprint', async (t) => {
  const rig = await proofRig(t);
  put(rig.root, 'src/new.js', 'new\n');
  assert.equal((await proof(rig)).code, 0);
  git(rig.root, 'add', 'src/new.js');
  assert.equal(statusLine(rig.root), 'passed', 'staged');
  commitAll(rig.root);
  assert.equal(statusLine(rig.root), 'passed', 'committed');
  put(rig.root, 'src/newer.js', 'x\n');
  assert.equal(statusLine(rig.root), 'stale');
});

test('a fingerprint of committed code is what earlier releases computed', (t) => {
  const root = gitProject(t);
  const base = git(root, 'rev-parse', 'HEAD').trim();
  put(root, 'src/a.js', 'x\n');
  commitAll(root);
  const oid = git(root, 'hash-object', 'src/a.js').trim();
  assert.equal(
    fingerprintOf(root, '01', 'code', base),
    sha256(JSON.stringify([[['src/a.js', oid]], []])),
  );
});

test('a record from an online run refuses "not sealed", from a host browser "browser not sealed", with another sim/ hash says so', async (t) => {
  const rig = await proven(t);
  const good = read(rig.root);
  const cases: [Change, RegExp, string][] = [
    [
      (r) => ({ ...r, result: 'fail', sealed: { containers: false, browser: null } }),
      /the proof run was not sealed/,
      'not sealed',
    ],
    [
      (r) => ({ ...r, result: 'fail', sealed: { containers: true, browser: false } }),
      /browser not sealed/,
      'not sealed',
    ],
    [
      (r) => ({ ...r, sim: 'f'.repeat(64) }),
      /used a different sim\/ from the one the owner signed/,
      'stale',
    ],
    [
      (r) => ({
        ...r,
        result: 'fail',
        problems: ['health changed, and the scope does not list it'],
      }),
      /the proof run did not pass: health changed/,
      'failed',
    ],
    [(r) => ({ ...r, phase: '02' }), /is not one phaseproof wrote for this phase/, 'not run'],
    [(r) => without(r, 'sealed'), /is not one phaseproof wrote for this phase/, 'not run'],
  ];
  for (const [change, why, state] of cases) {
    writeFileSync(proofFile(rig.root, '01'), JSON.stringify(good));
    rewrite(rig.root, change);
    const r = gate(rig.root);
    assert.equal(r.code, 1, String(why));
    assert.match(r.err, why);
    assert.equal(statusLine(rig.root), state, String(why));
  }
  writeFileSync(proofFile(rig.root, '01'), JSON.stringify(good).slice(0, 40));
  assert.match(gate(rig.root).err, /the proof record of phase 01 cannot be read/);
  rmSync(proofFile(rig.root, '01'));
  assert.match(gate(rig.root).err, /there is no proof run/);
  writeFileSync(proofFile(rig.root, '01'), JSON.stringify(good));
  assert.equal(gate(rig.root).code, 0);
});

test('approving again after the run asks for a fresh proof run', async (t) => {
  const rig = await proven(t);
  assert.equal(rig.bench.cli(rig.root, 'approve', '01').code, 0);
  const r = gate(rig.root);
  assert.match(r.err, /approved again after the proof run/);
  assert.equal((await proof(rig)).code, 0);
  assert.equal(gate(rig.root).code, 0);
});

test('a failed proof does not pass the gate; scenarios changed as the scope lists are named as a warning', async (t) => {
  const door: NonNullable<RigOptions['door']> = (_req, state) => ({
    body: { total: state.created === 3 ? 2 : 1 },
  });
  const scenarios = {
    total: ask('/total', 'The total is right.', {
      capture: { name: 't', pick: { total: 'json.total' } },
    }),
  };
  const unlisted = await proofRig(t, { door, scenarios });
  assert.equal((await proof(unlisted)).code, 1);
  assert.match(gate(unlisted.root).err, /the proof run did not pass: total changed/);
  assert.equal(statusLine(unlisted.root), 'failed');

  const listed = await proven(t, {
    door,
    scenarios,
    scope: `${PROOF}\n\n**Changes behaviour:** total`,
  });
  const r = gate(listed.root);
  assert.equal(r.code, 0, r.err);
  assert.match(
    r.out,
    /scenarios changed as listed under \*\*Changes behaviour:\*\* \(total\)\. Read the proof report/,
  );
});

test('an attempt that cannot start leaves no earlier pass behind, and says why; --no-run never writes one', async (t) => {
  const rig = await proven(t);
  setField(rig, 'failOn', /^version/);
  const r = await proof(rig);
  assert.equal(r.code, 1);
  assert.match(r.err, /daemon is not answering/);
  assert.ok(!existsSync(proofFile(rig.root, '01')));
  assert.equal((await proof(rig, '--no-run')).code, 0);
  assert.ok(!existsSync(proofFile(rig.root, '01')));
  assert.match(
    readFileSync(join(rig.root, '.phaseproof/proof/phase-01/index.html'), 'utf8'),
    /not from the run the gate would accept as proof/,
  );
  setField(rig, 'failOn', null);
});

test(
  'a proof cut off by a signal writes no record',
  { skip: process.platform === 'win32' ? 'Windows has no signals to send' : false },
  async (t) => {
    const rig = await proven(t);
    const child = CLI_CHILD;
    const log = join(rig.root, 'docker.log');
    put(rig.root, '.gitignore', 'docker.log\n');
    const run = spawn(process.execPath, [child, rig.root, '10', '20000', 'proof'], {
      stdio: 'ignore',
    });
    const done = new Promise((resolve) => run.on('exit', (code) => resolve(code)));
    t.after(() => run.kill('SIGKILL'));
    const atDoor = () => existsSync(log) && readFileSync(log, 'utf8').includes('DOOR');
    await waitFor(atDoor, 60_000, 'the run reaching the door');
    run.kill('SIGINT');
    assert.equal(await done, 130);
    assert.ok(!existsSync(proofFile(rig.root, '01')));
    assert.equal(judgeProof(rig.root, '01').state, 'not run');
  },
);

test('a phase without **Proof:** gates as before and status shows no proof line; its report can still be made', async (t) => {
  const plain = approvedProject(t);
  const r = gate(plain);
  assert.equal(r.code, 0, r.err);
  assert.equal(statusLine(plain), undefined);
  assert.ok(!existsSync(proofFile(plain, '01')));

  const rig = await proofRig(t, { scope: '' });
  assert.equal((await proof(rig)).code, 0);
  assert.equal(statusLine(rig.root), undefined);
  assert.equal(gate(rig.root).code, 0);
});

test('.phaseproof/proof/ is script-only and ignored by git, an older .gitignore included', async (t) => {
  const rig = await proofRig(t);
  const ignore = join(rig.root, '.phaseproof/.gitignore');
  writeFileSync(ignore, 'cache/\n');
  assert.equal((await proof(rig)).code, 0);
  assert.deepEqual(readFileSync(ignore, 'utf8').split('\n').filter(Boolean), ['cache/', 'proof/']);
  assert.equal(
    git(rig.root, 'status', '--porcelain', '--untracked-files=all', '--', '.phaseproof/proof'),
    '',
  );
  for (const file of [
    '.phaseproof/proof/phase-01/index.html',
    '.phaseproof/runs/phase-01-proof.json',
  ])
    assert.equal(
      decide({ root: rig.root, toolName: 'Write', toolInput: { file_path: join(rig.root, file) } })
        .allow,
      false,
      file,
    );
  for (const command of [
    'echo ok > .phaseproof/proof/phase-01/index.html',
    'rm -rf .phaseproof/proof',
  ])
    assert.equal(
      decide({ root: rig.root, toolName: 'Bash', toolInput: { command } }).allow,
      false,
      command,
    );
  assert.equal(
    decide({
      root: rig.root,
      toolName: 'Bash',
      toolInput: { command: 'phaseproof proof --no-run' },
    }).allow,
    true,
  );
});
