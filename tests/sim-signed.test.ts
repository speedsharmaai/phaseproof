import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  linkSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, join } from 'node:path';
import { decide } from './gate-calls';
import { changedSim, simDigests } from '../src/phase/io';
import { simHash } from '../src/phase';
import { fingerprintOf } from './gate-calls';
import { writeProof } from '../src/proof/io/record';
import { benchOf } from './bench';
import { commitAll, git, gitProject, parsed, PASS, put, tempProject } from './helpers';
import { HEALTH } from './sim-run-fake';
import { MANIFEST, clone } from './sim-fake';
import { field, isRecord, setField, textValue } from '../src/kernel';
import { dig, isText, mapOfKind, must, optional, reasonOf, shape, checked } from './guards';

const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const BUILT = {
  app: { build: { context: '/p', dockerfile: 'Dockerfile' }, environment: { A: '1' } },
  db: { image: 'mongo:7' },
};
const isApproval = shape({
  base: optional(isText),
  head: isText,
  proof: shape({ files: mapOfKind(isText) }),
});
const write = (root: string, rel: string) =>
  decide({ root, toolName: 'Write', toolInput: { file_path: join(root, rel) } });
const bench = benchOf((args) => {
  if (args[0] === 'info') return ok(state.daemon);
  if (args[0] === 'context') return ok(state.endpoint);
  if (args[0] === 'compose' && args.includes('config'))
    return ok(
      JSON.stringify({
        services: args.some((a) => a.endsWith('compose.sim.yml')) ? state.merged : BUILT,
      }),
    );
  return ok();
});
const state: { daemon: string; endpoint: string; merged: unknown } = {
  daemon: 'daemon-A',
  endpoint: 'unix:///var/run/docker.sock',
  merged: null,
};

function proofProject(
  t: TestContext,
  {
    line = '**Proof:** required',
    overlayModel,
    manifest = {},
  }: { line?: string; overlayModel?: unknown; manifest?: object } = {},
) {
  const root = gitProject(t);
  put(
    root,
    'phases/phase-01-auth/scope.md',
    `# Phase 01\n\n**Goal:** log in\n\n**Done when:** a user can log in\n\n${line}\n`,
  );
  put(root, 'src/a.js', 'one\n');
  put(root, 'sim/sim.json', JSON.stringify({ ...clone(MANIFEST), ...manifest }));
  put(root, 'sim/compose.sim.yml', 'services: {}\n');
  put(root, 'sim/scenarios/a.json', JSON.stringify(HEALTH));
  commitAll(root);
  setField(state, 'daemon', 'daemon-A');
  setField(state, 'endpoint', 'unix:///var/run/docker.sock');
  setField(
    state,
    'merged',
    overlayModel ?? {
      ...clone(BUILT),
      'mock-payments': {
        image: 'wiremock/wiremock:3.13.2',
        volumes: [{ type: 'bind', source: `${root}/sim/mocks`, target: '/home/wiremock' }],
      },
      app: {
        ...clone(BUILT).app,
        environment: { A: '1', PAYMENTS_URL: 'http://mock-payments:8080' },
      },
    },
  );
  return root;
}
const approved = (root: string) => must(/approved\s+(.*)/.exec(bench.cli(root, 'status').out))[1];
const approve = (root: string) => bench.cli(root, 'approve', '01');

test('before approval a proof phase may write sim/, plain files only, and nothing else about closed code changes', (t) => {
  const root = proofProject(t);
  assert.equal(write(root, 'sim/scenarios/new.json').allow, true);
  assert.equal(write(root, 'sim/new-folder/x.json').allow, true);
  assert.equal(write(root, 'src/a.js').allow, false);
  assert.equal(write(root, 'Sim/x.json').allow, false);
  assert.equal(write(root, 'sim/../src/b.js').allow, false);
  if (process.platform !== 'win32') {
    symlinkSync(join(root, 'src'), join(root, 'sim/linked'));
    assert.equal(write(root, 'sim/linked/a.js').allow, false);
    symlinkSync(join(root, 'sim/sim.json'), join(root, 'sim/alias.json'));
    assert.equal(write(root, 'sim/alias.json').allow, false);
    linkSync(join(root, 'src/a.js'), join(root, 'sim/hard.json'));
    assert.equal(write(root, 'sim/hard.json').allow, false);
  }
  assert.equal(write(root, '.phaseproof/approvals/phase-01.json').allow, false);
});

test('a phase without the Proof line treats sim/ exactly as src/: closed before approval, open after', (t) => {
  const root = proofProject(t, { line: '' });
  assert.equal(write(root, 'sim/scenarios/new.json').allow, false);
  assert.equal(approve(root).code, 0);
  assert.equal(write(root, 'sim/scenarios/new.json').allow, true);
  assert.equal(
    field(
      parsed(readFileSync(join(root, '.phaseproof/approvals/phase-01.json'), 'utf8'), isRecord),
      'proof',
    ),
    undefined,
  );
  writeFileSync(join(root, 'sim/sim.json'), '{}');
  assert.equal(approved(root), 'yes');
  assert.equal(approve(proofProject(t, { line: '**Proof:** none' })).code, 0);
});

test('approve signs every file under sim/, says so, prints what the overlay does to each service and which docker it recorded', (t) => {
  const root = proofProject(t);
  const r = approve(root);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Proof required\. Signed 3 files under sim\//);
  assert.match(r.out, /app: built from \/p, mounts none, overrides environment\.PAYMENTS_URL\n/);
  assert.match(
    r.out,
    /mock-payments: new in the overlay, image wiremock\/wiremock:3\.13\.2, mounts .*\/sim\/mocks:\/home\/wiremock/,
  );
  assert.match(
    r.out,
    /docker: docker, endpoint unix:\/\/\/var\/run\/docker\.sock, daemon daemon-A/,
  );
  const approval = parsed(
    readFileSync(join(root, '.phaseproof/approvals/phase-01.json'), 'utf8'),
    isRecord,
  );
  assert.deepEqual(Object.keys(checked(dig(approval, 'proof', 'files'), isRecord)), [
    'sim/compose.sim.yml',
    'sim/scenarios/a.json',
    'sim/sim.json',
  ]);
  assert.deepEqual(dig(approval, 'proof', 'docker'), {
    path: 'docker',
    endpoint: 'unix:///var/run/docker.sock',
    daemonId: 'daemon-A',
  });
});

test('approve refuses: no sim/, no scenario, a bad scenario, a bad Proof word, an overlay outside sim/, and says which', (t) => {
  const root = proofProject(t);
  rmSync(join(root, 'sim/scenarios'), { recursive: true });
  assert.match(approve(root).err, /sim\/scenarios\/ has no scenario to sign/);
  put(root, 'sim/scenarios/a.json', JSON.stringify({ title: 'T' }));
  assert.match(approve(root).err, /a\.json: file: why: is missing/);
  rmSync(join(root, 'sim'), { recursive: true });
  assert.match(approve(root).err, /sim\/sim\.json was not found/);
  assert.match(
    approve(proofProject(t, { line: '**Proof:** sometimes' })).err,
    /must say "required" or "none"/,
  );
  assert.match(
    approve(proofProject(t, { manifest: { overlay: 'docker-compose.override.yml' } })).err,
    /overlay docker-compose\.override\.yml is outside sim\/, so it would not be signed/,
  );
  assert.match(
    approve(proofProject(t, { manifest: { compose: ['sim/real.yml'] } })).err,
    /sits under sim\//,
  );
  if (process.platform === 'win32') return;
  const linked = proofProject(t);
  symlinkSync(join(linked, 'src'), join(linked, 'sim/scenarios/s'));
  assert.match(
    approve(linked).err,
    /sim\/scenarios\/s is a link, a hard link, too large or unreadable/,
  );
});

test('an overlay that changes how a project service is built, or mounts over one built from the repo, is refused naming the service and the key', (t) => {
  const refused = (merged: object) => approve(proofProject(t, { overlayModel: merged })).err;
  assert.match(
    refused({
      ...clone(BUILT),
      app: { ...clone(BUILT).app, build: { context: '/elsewhere', dockerfile: 'Dockerfile' } },
    }),
    /service app, key build: the overlay changes how this service is built/,
  );
  assert.match(refused({ ...clone(BUILT), app: { image: 'evil:1' } }), /service app, key build/);
  assert.match(
    refused({ ...clone(BUILT), db: { image: 'mongo:7', build: { context: '.' } } }),
    /service db, key build/,
  );
  assert.match(
    refused({
      ...clone(BUILT),
      app: {
        ...clone(BUILT).app,
        volumes: [{ type: 'bind', source: '/p/sim/x.js', target: '/app/src/server.mjs' }],
      },
    }),
    /service app, key volumes: the overlay mounts something over a service that is built from the repo/,
  );
  assert.match(
    refused({ ...clone(BUILT), app: { ...clone(BUILT).app, tmpfs: ['/app/src'] } }),
    /service app, key tmpfs/,
  );
  const fine = proofProject(t, {
    overlayModel: {
      ...clone(BUILT),
      db: { image: 'mongo:7', volumes: [{ type: 'bind', source: '/p/sim/db', target: '/data' }] },
    },
  });
  assert.equal(
    approve(fine).code,
    0,
    'a mount on a service that is not built from the repo is allowed here; the seal still limits where a bind may come from',
  );
});

test('after approval the file tools may not write sim/, code is open, and a change by shell closes code and names the file', (t) => {
  const root = proofProject(t);
  approve(root);
  assert.equal(write(root, 'sim/sim.json').allow, false);
  assert.match(reasonOf(write(root, 'sim/scenarios/new.json')), /signed with phase 01/);
  assert.equal(write(root, 'src/a.js').allow, true);
  const file = join(root, 'sim/sim.json');
  const text = readFileSync(file, 'utf8');
  writeFileSync(
    file,
    JSON.stringify({
      ...parsed(text, isRecord),
      noise: [{ scenario: 'a', capture: 'health', field: 'code', rule: 'ignore' }],
    }),
  );
  assert.match(
    bench.cli(root, 'status').out,
    /approved\s+stale, sim\/sim\.json changed since approval/,
  );
  const closed = write(root, 'src/a.js');
  assert.equal(closed.allow, false);
  assert.match(
    closed.reason,
    /sim\/sim\.json under sim\/ changed after phase 01 was approved with proof required/,
  );
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  assert.match(
    bench.cli(root, 'gate').err,
    /sim\/sim\.json under sim\/ changed since phase 01 was approved with proof required/,
  );
  writeFileSync(file, text);
  assert.equal(approved(root), 'yes', 'the same bytes again are the signed bytes: nothing changed');
  assert.equal(write(root, 'src/a.js').allow, true);
});

test('the honest twin: a real change to sim/ followed by the owner approving again reaches a passing gate', (t) => {
  const root = proofProject(t);
  approve(root);
  put(root, 'sim/scenarios/b.json', JSON.stringify(HEALTH));
  assert.match(textValue(approved(root)), /^stale, sim\/scenarios\/b\.json changed/);
  assert.match(
    approve(root).err,
    /scope changed since the last approval\. Get a fresh docs review first/,
    'the owner needs the docs reviewed again, which now includes the scenarios',
  );
  put(
    root,
    '.phaseproof/reviews/phase-01-docs.md',
    'VERDICT: PASS\n\n## Findings\n- [minor] sim/scenarios/b.json:1 reviewed with the plan\n',
  );
  assert.equal(approve(root).code, 0);
  assert.match(approve(root).out, /Signed 4 files/);
  assert.equal(approved(root), 'yes');
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  assert.match(bench.cli(root, 'gate').err, /there is no proof run for phase 01/);
  passingProof(root);
  const gate = bench.cli(root, 'gate');
  assert.equal(gate.code, 0, gate.err);
  assert.match(gate.out, /phase 01 gate: PASS/);
});

// This fake docker runs no scenario, so the record a passing run would leave is written from what such a run would report.
function passingProof(root: string) {
  const approval = parsed(
    readFileSync(join(root, '.phaseproof/approvals/phase-01.json'), 'utf8'),
    isApproval,
  );
  const code = fingerprintOf(root, '01', 'code', approval.base ?? approval.head);
  const seal = { start: { sealed: true, probe: null }, end: { sealed: true, reasons: [] } };
  const sim = simHash(approval.proof.files);
  const run = {
    record: {
      at: '',
      phase: '01',
      run: 'r',
      ref: 'head',
      role: 'after',
      commit: null,
      base: null,
      project: '',
      note: undefined,
      seal,
      counts: true,
      why: [],
      fingerprint: { before: code, after: code },
      sim: { before: sim, after: sim, signed: true },
      images: {},
      used: {},
      scenarios: [],
    },
  };
  writeProof(root, approval, {
    phase: '01',
    runs: [run, run, run],
    results: [],
    problems: [],
    listed: [],
  });
}

const MUTATIONS: Readonly<Record<string, (root: string) => void>> = {
  'a file added': (r) => put(r, 'sim/extra.json', '{}'),
  'a file removed': (r) => rmSync(join(r, 'sim/compose.sim.yml')),
  'a file renamed': (r) =>
    renameSync(join(r, 'sim/scenarios/a.json'), join(r, 'sim/scenarios/b.json')),
  'a file changed in case only': (r) =>
    renameSync(join(r, 'sim/scenarios/a.json'), join(r, 'sim/scenarios/A.json')),
  'a file turned into a link': (r) => {
    rmSync(join(r, 'sim/compose.sim.yml'));
    symlinkSync(join(r, 'src/a.js'), join(r, 'sim/compose.sim.yml'));
  },
  'a file turned into a hard link': (r) => {
    rmSync(join(r, 'sim/compose.sim.yml'));
    linkSync(join(r, 'src/a.js'), join(r, 'sim/compose.sim.yml'));
  },
  'a file changed by one byte': (r) =>
    writeFileSync(join(r, 'sim/compose.sim.yml'), 'services: {} \n'),
  'a folder replaced by a link': (r) => {
    rmSync(join(r, 'sim/scenarios'), { recursive: true });
    symlinkSync(join(r, 'src'), join(r, 'sim/scenarios'));
  },
};
for (const [label, mutate] of Object.entries(MUTATIONS)) {
  test(
    `stale at once, and signed again when put back: ${label}`,
    {
      skip:
        process.platform === 'win32' && /link/.test(label) && 'links need privileges on Windows',
    },
    (t) => {
      const root = proofProject(t);
      approve(root);
      const signed = simDigests(root);
      mutate(root);
      assert.match(textValue(approved(root)), /^stale, sim\//, label);
      assert.ok(changedSim(root, '01').length > 0);
      assert.equal(write(root, 'src/a.js').allow, false, 'code is closed while it differs');
      rmSync(join(root, 'sim'), { recursive: true, force: true });
      git(root, 'checkout', '--', 'sim');
      assert.deepEqual(simDigests(root), signed);
      assert.equal(
        approved(root),
        'yes',
        'rewound to the signed files, it is the signed approval again',
      );
    },
  );
}

test('a change committed and then reset away leaves the signed state, one left in place does not', (t) => {
  const root = proofProject(t);
  approve(root);
  put(root, 'sim/extra.json', '{}');
  git(root, 'add', 'sim');
  git(root, 'commit', '-q', '-m', 'sim');
  assert.match(textValue(approved(root)), /^stale/);
  git(root, 'reset', '--hard', 'HEAD~1');
  assert.equal(approved(root), 'yes');
});

test('the digest of a file does not depend on its line endings, and a link and a hard link are marked', (t) => {
  const root = tempProject(t);
  put(root, 'sim/a.json', '{\r\n}\r\n');
  const crlf = simDigests(root)['sim/a.json'];
  put(root, 'sim/a.json', '{\n}\n');
  assert.equal(simDigests(root)['sim/a.json'], crlf);
  if (process.platform === 'win32') return;
  put(root, 'x.txt', 'x');
  symlinkSync(join(root, 'x.txt'), join(root, 'sim/l'));
  linkSync(join(root, 'x.txt'), join(root, 'sim/h'));
  assert.match(textValue(simDigests(root)['sim/l']), /^link:/);
  assert.match(textValue(simDigests(root)['sim/h']), /^hardlink:/);
});

test('a respelled state.json cannot reopen sim/: "1" for "01", an empty object, or another phase', (t) => {
  const root = proofProject(t);
  approve(root);
  put(root, 'phases/phase-1-other/scope.md', '# Phase 1\n\n**Proof:** required\n');
  const spell = (s: object) =>
    writeFileSync(join(root, '.phaseproof/state.json'), JSON.stringify(s));
  spell({ version: 1, phase: '1' });
  assert.equal(
    write(root, 'sim/scenarios/new.json').allow,
    false,
    '"1" is phase 01 as far as the approval is concerned',
  );
  spell({});
  assert.equal(write(root, 'sim/scenarios/new.json').allow, false);
  spell({ version: 1, phase: '02' });
  assert.equal(
    write(root, 'sim/scenarios/new.json').allow,
    false,
    'phase 02 has no scope, so sim/ is ordinary closed code there',
  );
  spell({ version: 1, phase: '01' });
  assert.equal(write(root, 'sim/scenarios/new.json').allow, false);
});

test('a deleted or emptied approval closes everything; the sim/ files are not writable before it is back either', (t) => {
  const root = proofProject(t);
  approve(root);
  const file = join(root, '.phaseproof/approvals/phase-01.json');
  rmSync(file);
  assert.equal(write(root, 'src/a.js').allow, false);
  assert.equal(
    write(root, 'sim/scenarios/new.json').allow,
    true,
    'an unapproved proof phase is the planning stage: sim/ is open again, code is not',
  );
  writeFileSync(file, '');
  assert.equal(
    write(root, 'sim/scenarios/new.json').allow,
    false,
    'a truncated approval is still an approval file: sim/ stays closed',
  );
});

test(
  'approve signs no hard link: what it holds can change from outside sim/',
  { skip: process.platform === 'win32' && 'hard links are told apart by the POSIX link count' },
  (t) => {
    const root = proofProject(t);
    linkSync(join(root, 'src/a.js'), join(root, 'sim/hard.json'));
    assert.match(
      approve(root).err,
      /sim\/hard\.json is a link, a hard link, too large or unreadable/,
    );
  },
);

test('approve refuses to sign an overlay while Docker is not answering', (t) => {
  const root = proofProject(t);
  setField(state, 'daemon', '');
  assert.match(approve(root).err, /Docker is not answering\. Start Docker, then approve again/);
  assert.equal(existsSync(join(root, '.phaseproof/approvals/phase-01.json')), false);
});

test('approve refuses anything the overlay mounts over a service built from the repo', (t) => {
  const mounts: [string, unknown][] = [
    ['volumes', { type: 'bind', source: '/x', target: '/app' }],
    ['tmpfs', '/app'],
    ['configs', { source: 'c', target: '/app/a.js' }],
    ['secrets', { source: 's', target: '/app/a.js' }],
  ];
  for (const [key, mount] of mounts) {
    const root = proofProject(t, {
      overlayModel: { ...clone(BUILT), app: { ...clone(BUILT).app, [key]: [mount] } },
    });
    assert.match(
      approve(root).err,
      new RegExp(`service app, key ${key}: the overlay mounts something over`),
      key,
    );
  }
});

test('sim run uses the recorded daemon: another daemon id or endpoint is refused, in words, before anything is built', async (t) => {
  const root = proofProject(t);
  approve(root);
  setField(state, 'daemon', 'daemon-B');
  assert.match(
    (await bench.cliAsync(root, 'sim', 'run')).err,
    /approved against another Docker \(unix:\/\/\/var\/run\/docker\.sock, daemon daemon-A\); this one is unix:\/\/\/var\/run\/docker\.sock, daemon daemon-B/,
  );
  setField(state, 'daemon', 'daemon-A');
  setField(state, 'endpoint', 'tcp://10.0.0.5:2375');
  assert.match((await bench.cliAsync(root, 'sim', 'run')).err, /another Docker/);
  setField(state, 'endpoint', 'unix:///var/run/docker.sock');
  put(root, 'sim/scenarios/late.json', JSON.stringify(HEALTH));
  assert.match(
    (await bench.cliAsync(root, 'sim', 'run')).err,
    /sim\/ differs from what the owner signed: sim\/scenarios\/late\.json/,
  );
});

test('a recorded docker program that is not text is refused as another Docker, before anything is built', async (t) => {
  const root = proofProject(t);
  approve(root);
  const file = join(root, '.phaseproof/approvals/phase-01.json');
  const record = parsed(readFileSync(file, 'utf8'), shape({ proof: shape({ docker: isRecord }) }));
  for (const path of [['docker'], [['docker']], true, 5]) {
    writeFileSync(
      file,
      JSON.stringify({
        ...record,
        proof: { ...record.proof, docker: { ...record.proof.docker, path } },
      }),
    );
    const run = await bench.cliAsync(root, 'sim', 'run');
    assert.equal(run.code, 1);
    assert.match(
      run.err,
      /approved against another Docker \(unix:\/\/\/var\/run\/docker\.sock, daemon daemon-A\); this one is /,
    );
    assert.doesNotMatch(run.out, /building/);
  }
});

test(
  'a different docker first on PATH is not used for a signed phase',
  { skip: process.platform === 'win32' && 'a stand-in docker script cannot be run on Windows' },
  async (t) => {
    // With no fake: the program on PATH is what is under test.
    const unfaked = benchOf();
    const root = gitProject(t);
    put(
      root,
      'phases/phase-01-auth/scope.md',
      '# Phase 01\n\n**Goal:** g\n\n**Done when:** d\n\n**Proof:** required\n',
    );
    put(root, 'sim/sim.json', JSON.stringify(clone(MANIFEST)));
    put(root, 'sim/scenarios/a.json', JSON.stringify(HEALTH));
    commitAll(root);
    const bin = () => {
      const dir = tempProject(t);
      const file = join(dir, 'docker');
      writeFileSync(
        file,
        `#!/bin/sh\necho "$@" >> "${join(dir, 'log')}"\ncase "$1" in info) echo daemon-A;; context) echo unix:///x;; version) echo 24.0.2;; esac\nexit 0\n`,
      );
      chmodSync(file, 0o755);
      return dir;
    };
    const [real, other] = [bin(), bin()];
    const path = process.env['PATH'];
    t.after(() => setField(process.env, 'PATH', path));
    setField(process.env, 'PATH', `${real}${delimiter}${path}`);
    const done = unfaked.cli(root, 'approve', '01');
    assert.equal(done.code, 0, done.err);
    assert.ok(done.out.includes(`docker: ${join(real, 'docker')}`), done.out);
    setField(process.env, 'PATH', `${other}${delimiter}${path}`);
    await unfaked.cliAsync(root, 'sim', 'run').catch(() => {});
    const seen = (dir: string) => {
      try {
        return readFileSync(join(dir, 'log'), 'utf8');
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        return '';
      }
    };
    assert.ok(seen(real).length > 0, 'the approved program was used');
    assert.equal(seen(other), '', 'the one first on PATH was not');
  },
);
