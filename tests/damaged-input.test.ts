import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { isSkipLine, ownerAction } from '../src/gate';
import { recordReview, snapshot, storeDir, verify } from '../src/gate/io';
import { judge } from '../src/hosts/io';
import { planFor } from '../src/install/io/plan';
import { writeHost } from '../src/install/io/write-host';
import { withinTime, writeText } from '../src/kernel/io';
import { loadRuns } from '../src/proof/io/runs';
import { onlineSetup, runProgram, simDrift } from '../src/sim/io';
import { removeComposeFiles } from '../src/sim/io/environment/records';
import { stepFound } from '../src/sim/scenarios/step';
import {
  cli,
  cliAsync,
  commitAll,
  fakeTool,
  gitProject,
  put,
  readAll,
  tempProject,
  parsed,
} from './helpers';
import { checked } from './guards';
import { isRecord } from '../src/kernel';

// Installed hooks have a time limit, and one that runs out of it lets the call through. So these
// start the real hook with the shortest limit any tool gives it.
const HOOK = fileURLToPath(new URL('../scripts/hook.mjs', import.meta.url));
const hookAnswer = (
  root: string,
  tool_name: string,
  tool_input: object,
  ...host: string[]
): string => {
  const input = JSON.stringify({
    cwd: root,
    hook_event_name: 'PreToolUse',
    tool_use_id: 'one',
    tool_name,
    tool_input,
  });
  const env = { ...process.env, CLAUDE_PROJECT_DIR: '' };
  const r = spawnSync(process.execPath, [HOOK, ...host], {
    input,
    env,
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.equal(r.error, undefined);
  return r.stdout;
};
// The same limit for a single function. It ends a pattern that would go on for hours.
const inTime = (run: () => unknown): unknown =>
  runInNewContext('run()', { run }, { timeout: 10_000 });

const writeAnswer = (root: string): string =>
  hookAnswer(root, 'Write', { file_path: join(root, 'src/a.js'), content: 'x' });

const nested = (levels: number): string => `${'['.repeat(levels)}${']'.repeat(levels)}`;
const CONFIG = '.phaseproof/config.json';
const APPROVAL = '.phaseproof/approvals/phase-01.json';
const HOSTS = '.phaseproof/approvals/hosts.json';

const isWriteAllowed = (root: string): boolean => judge({ root, write: ['src/a.js'] }).allow;

const approved = (t: TestContext): string => {
  const root = gitProject(t);
  assert.equal(cli(root, 'approve', '01').code, 0);
  return root;
};

const edit = (
  root: string,
  file: string,
  change: (held: Record<string, unknown>) => unknown,
): void => {
  put(root, file, JSON.stringify(change(parsed(readFileSync(join(root, file), 'utf8'), isRecord))));
};

test('a config nested too deep to walk counts as broken, so the approval no longer holds', (t) => {
  for (const setting of ['"kind":', '"kind":"http","baseUrl":']) {
    const root = approved(t);
    assert.equal(isWriteAllowed(root), true);
    put(root, CONFIG, `{"checks":["true"],"providers":{"x":{${setting}${nested(20_000)}}}}`);
    assert.equal(isWriteAllowed(root), false, setting);
    assert.match(cli(root, 'doctor').out, /config\.json cannot be read as JSON .*nested too deep/);
  }
});

test('a scope with a very long run of the same characters does not hold the hook up', (t) => {
  const root = gitProject(t);
  const lines = [
    `a${'<!'.repeat(75_000)}<!---->${'---->'.repeat(75_000)}b`,
    `**Locked tests:** a${' '.repeat(200_000)}b`,
    `**Locked tests:** a${' ('.repeat(200_000)}`,
  ];
  for (const line of lines) {
    put(root, 'phases/phase-01-auth/scope.md', `# Phase 01\n\n${line}\n`);
    assert.match(writeAnswer(root), /phase 01 is not approved/, line.slice(0, 30));
  }
});

test('a command with a very long run of the same characters is still read', (t) => {
  const root = gitProject(t);
  // Longer commands are not taken apart, and what stands inside brackets is read once per bracket.
  const inside = (words: string): string =>
    `${'$('.repeat(10)}${words}${')'.repeat(10)}; npx phaseproof approve 01`;
  const commands = [
    `${'node phaseproof.mjs sim '.repeat(20_000)}; node phaseproof.mjs sim run --online`,
    inside(`${'@'.repeat(60_000)}/`),
    inside(`'${'#'.repeat(60_000)}\n'`),
    inside(`sh -${'c'.repeat(60_000)}1`),
  ];
  for (const command of commands) {
    assert.match(hookAnswer(root, 'Bash', { command }), /"deny"/, command.slice(0, 40));
  }
  assert.equal(
    inTime(() => ownerAction('node phaseproof.mjs sim '.repeat(20_000))),
    null,
  );
});

test('a patch with very long lines, empty lines or paths is still read', (t) => {
  const root = gitProject(t);
  assert.equal(cli(root, 'install', 'codex').code, 0);
  const starts = [
    `*** Begin Patch\n*** Add File: docs/b.md\n+a${' '.repeat(300_000)}b`,
    `${'\n'.repeat(300_000)}*** Begin Patch`,
    `*** Begin Patch\n*** Add File: ${'tests/'.repeat(60_000)}b.md\n+x`,
    `*** Begin Patch\n*** Add File: ${' '.repeat(200_000)}b/c.md\n+x`,
  ];
  for (const start of starts) {
    const command = `${start}\n*** Add File: src/a.js\n+x\n*** End Patch`;
    const said = hookAnswer(root, 'apply_patch', { command }, '--host', 'codex');
    assert.match(said, /phase 01 is not approved/, start.slice(0, 50));
  }
});

test('a line that switches tests off is found behind any number of brackets', () => {
  const cases = [
    ['a.test.js', '{ ', '{ skip: true'],
    ['a.test.js', '{', '} { a, only: true'],
    ['ATest.java', '@Test(', '@Test(a @B, enabled = false'],
    ['ATests.swift', '@Test(', '@Test("x", .disabled'],
  ] as const;
  for (const [file, padding, skip] of cases) {
    assert.equal(
      inTime(() => isSkipLine(file, padding.repeat(200_000))),
      false,
      padding,
    );
    assert.equal(
      inTime(() => isSkipLine(file, `${padding.repeat(200_000)}${skip}`)),
      true,
      skip,
    );
  }
  assert.equal(isSkipLine('a.test.js', '{ a } skip: true'), false);
  assert.equal(isSkipLine('ATest.java', '@Test(a) enabled = false'), false);
});

test('work that never gets done is ended, and an answer or an error comes through as it is', () => {
  const never = (): never => {
    for (;;) Math.random();
  };
  assert.equal(withinTime<string>(100, never, 'late'), 'late');
  assert.equal(
    withinTime(5000, () => 'done', 'late'),
    'done',
  );
  assert.throws(() => withinTime(5000, () => assert.fail('mine'), 'late'), /mine/);
});

test('a call that takes too long to judge is refused', (t) => {
  const root = gitProject(t);
  const listed = Array.from({ length: 10_000 }, (_, n) => `tests/locked-${n}.test.js`);
  put(
    root,
    'phases/phase-01-auth/scope.md',
    `# Phase 01\n\n**Locked tests:** ${listed.join(', ')}\n`,
  );
  const files = Array.from({ length: 10_000 }, (_, n) => `*** Add File: docs/${n}.md\n+x\n`);
  const command = `*** Begin Patch\n${files.join('')}*** Add File: src/a.js\n+x\n*** End Patch`;
  assert.match(
    hookAnswer(root, 'apply_patch', { command }, '--host', 'codex'),
    /took too long, so it is refused/,
  );
});

const noPipes = process.platform === 'win32' && 'Windows has no named pipes in a folder';
test('a pipe where a file was does not hold the hook up', { skip: noPipes }, (t) => {
  const pipeAt = (root: string, file: string): void => {
    rmSync(join(root, file), { force: true });
    assert.equal(spawnSync('mkfifo', [join(root, file)]).status, 0);
  };
  const files = [CONFIG, 'phases/phase-01-auth/scope.md', '.phaseproof/state.json', APPROVAL];
  for (const file of files) {
    const root = approved(t);
    assert.equal(writeAnswer(root), '');
    pipeAt(root, file);
    assert.match(writeAnswer(root), /"deny"/, file);
  }
  const root = gitProject(t);
  put(root, 'tests/a.test.js', 'x');
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n\n**Locked tests:** tests/a.test.js\n');
  assert.equal(cli(root, 'approve', '01').code, 0);
  pipeAt(root, 'tests/a.test.js');
  assert.match(writeAnswer(root), /tests\/a\.test\.js changed after phase 01 was approved/);
  pipeAt(root, '.phaseproof/cache.json');
  assert.throws(() => writeText(join(root, '.phaseproof/cache.json'), 'x'), /is not a file/);
});

test('an approval that cannot be read approves nothing', (t) => {
  for (const damaged of ['{', '[]', '', `{"size":"full","x":${nested(1001)}}`]) {
    const root = approved(t);
    assert.equal(isWriteAllowed(root), true);
    put(root, APPROVAL, damaged);
    put(root, '.phaseproof/reviews/phase-01-code.md', 'VERDICT: PASS\n');
    assert.match(
      writeAnswer(root),
      /approvals\/phase-01\.json cannot be read/,
      damaged.slice(0, 20),
    );
    assert.match(cli(root, 'status').out, /approved\s+damaged/);
    assert.match(cli(root, 'doctor').out, /FAIL .*phase-01\.json cannot be read/);
    const gate = cli(root, 'gate', '01');
    assert.equal(gate.code, 1);
    assert.match(gate.err, /phase-01\.json cannot be read/);
    assert.equal(cli(root, 'approve', '01').code, 0);
    assert.equal(isWriteAllowed(root), true);
  }
});

test('approving over an approval that cannot be read says what is lost', (t) => {
  const root = approved(t);
  assert.doesNotMatch(cli(root, 'approve', '01').out, /earlier approval/);
  put(root, APPROVAL, '{');
  assert.match(
    cli(root, 'approve', '01').out,
    /The earlier approval could not be read, so .* was not checked/,
  );
});

const SCOPE = 'phases/phase-01-auth/scope.md';
const LOCKED = 'tests/kept.test.js';
const locking = (root: string, ...paths: string[]): string => {
  put(root, LOCKED, "test('a', () => {});\n");
  return put(root, SCOPE, `# Phase 01\n\n**Locked tests:** ${paths.join(', ')}\n`);
};
const lockedAnswer = (root: string): string =>
  hookAnswer(root, 'Write', { file_path: join(root, LOCKED), content: 'x' });

test('a test the scope locks stays closed when the approval cannot be read', (t) => {
  const root = gitProject(t);
  locking(root, LOCKED);
  assert.equal(lockedAnswer(root), '');
  assert.equal(cli(root, 'approve', '01').code, 0);
  put(root, APPROVAL, '{');
  assert.match(lockedAnswer(root), /kept\.test\.js is a locked test/);
});

// A hook that runs out of memory lets the call through.
test('a planning document of any size is answered, and cannot be approved', (t) => {
  for (const name of ['scope.md', 'tasks.md', 'screens.md']) {
    const root = gitProject(t);
    const file = join(root, 'phases/phase-01-auth', name);
    // The case where an unread document would look like the one that was signed.
    writeFileSync(file, '');
    put(root, '.phaseproof/reviews/phase-01-design.md', 'VERDICT: PASS\n');
    assert.equal(cli(root, 'approve', '01').code, 0);
    assert.equal(writeAnswer(root), '');
    writeFileSync(file, Buffer.alloc(250_000_000, '\n'));
    assert.match(writeAnswer(root), /changed after phase 01 was approved|scope/, name);
    assert.match(cli(root, 'doctor').out, new RegExp(`FAIL .*${name} of phase 01 is over 10 MB`));
    const r = cli(root, 'approve', '01');
    assert.equal(r.code, 1);
    assert.match(r.err, new RegExp(`phase-01-auth/${name} is over 10 MB`));
    writeFileSync(file, Buffer.alloc(10_000_000, '\n'));
    assert.match(writeAnswer(root), /changed after phase 01 was approved|scope/, name);
  }
});

test('a locked test of any size is answered, and one too long to compare is not locked', (t) => {
  const root = gitProject(t);
  locking(root, LOCKED);
  assert.equal(cli(root, 'approve', '01').code, 0);
  writeFileSync(join(root, LOCKED), Buffer.alloc(500_000_000, '\r\n'));
  assert.match(writeAnswer(root), /kept\.test\.js/);
  const r = cli(root, 'approve', '01');
  assert.equal(r.code, 1);
  assert.match(r.err, /kept\.test\.js is over 16 MB/);
});

test('a command is recorded also when it takes too long to tell whether code is open', (t) => {
  const root = approved(t);
  const spellings = Array.from(
    { length: 200 },
    (_, at) => `tests${'/'.repeat(at + 1)}kept.test.js`,
  );
  locking(root, ...spellings);
  writeFileSync(join(root, LOCKED), Buffer.alloc(16_000_000, '\r\n'));
  assert.equal(hookAnswer(root, 'Bash', { command: 'ls' }), '');
  put(root, 'src/a.js', 'changed');
  assert.deepEqual(verify(root, 'one')?.changed, ['src/a.js']);
});

test('a config longer than any real one counts as broken, before it is parsed', (t) => {
  const root = approved(t);
  put(root, CONFIG, `{"checks":["true"],"x":[${'[],'.repeat(10_000_000)}[]]}`);
  assert.match(writeAnswer(root), /config\.json changed after phase 01 was approved/);
  assert.match(cli(root, 'doctor').out, /config\.json cannot be read as JSON .*too long/);
});

test('the record of a very large folder still shows what a command changed', (t) => {
  const root = gitProject(t);
  snapshot(root, 'one', { background: false });
  const folder = `${storeDir(root)}`;
  const [name] = readdirSync(folder);
  const file = join(folder, `${name}`);
  const record = parsed(readFileSync(file, 'utf8'), isRecord);
  writeFileSync(file, JSON.stringify({ ...record, padding: 'x'.repeat(31_000_000) }));
  put(root, 'src/a.js', 'changed');
  assert.deepEqual(verify(root, 'one')?.changed, ['src/a.js']);
});

test('the record of a code review with very many files still stops the gate', (t) => {
  const root = approved(t);
  put(root, 'src/a.js', 'reviewed');
  const review = put(root, '.phaseproof/reviews/phase-01-code.md', 'VERDICT: PASS\n');
  recordReview(root, review);
  edit(root, '.phaseproof/runs/phase-01-code-review.json', (held) => ({
    ...held,
    padding: 'x'.repeat(31_000_000),
  }));
  assert.equal(cli(root, 'gate', '01').code, 0);
  rmSync(join(root, '.phaseproof/gates/phase-01.json'), { force: true });
  put(root, 'src/a.js', 'changed');
  assert.match(
    cli(root, 'gate', '01').err,
    /code changed after the code review was saved: src\/a\.js/,
  );
});

test('the flag counts only in the command that runs the script', () => {
  const cases = [
    ['node phaseproof.mjs sim status; node phaseproof.mjs sim up x --online', 'sim up --online'],
    ['node phaseproof.mjs sim status node phaseproof.mjs sim run --online', 'sim run --online'],
    ['node phaseproof.mjs\nsim run --online', 'sim run --online'],
    ['node phaseproof.mjs sim run\n--online', null],
    ['node phaseproof.mjs sim runs --online', null],
    ['node phaseproof.mjs sim run --online-ish', null],
    ['--online node phaseproof.mjs sim run', null],
    ['node phaseproof.mjs sim\u0000 run --online', null],
  ] as const;
  for (const [command, expected] of cases) assert.equal(ownerAction(command), expected, command);
});

test('a name every object has is not a provider, a kind or a command', (t) => {
  const root = gitProject(t, {
    providers: { x: { kind: 'constructor' }, y: { kind: 'toString' }, z: { kind: ['http'] } },
  });
  for (const name of ['x', 'y', 'z'])
    assert.match(cli(root, 'allow', name).err, /is not a kind\. Use "http" or "command"/);
  for (const name of ['__proto__', 'constructor']) {
    assert.match(cli(root, 'allow', name).err, /is not a provider/, name);
    assert.match(cli(root, 'allow', '--remove', name).err, /is not allowed/, name);
    const unknown = cli(root, name);
    assert.equal(unknown.code, 2, name);
    assert.match(unknown.err, /usage/i);
  }
  assert.equal(existsSync(join(root, '.phaseproof/outside-reviews.jsonl')), false);
});

test('an outside reviewer gets the brief as it is, whatever dollar signs are in it', async (t) => {
  const tool = fakeTool(t);
  const script = put(
    tool.dir,
    'echo.cjs',
    "process.stdout.write('VERDICT: PASS\\n\\n' + process.argv[2]);",
  );
  const command = [process.execPath, script, '{prompt}'];
  const root = gitProject(t, {
    providers: { mine: { kind: 'command', command, input: 'arg' } },
    roles: { 'doc-reviewer': [{ model: 'opus' }, { provider: 'mine', model: 'm' }] },
  });
  put(root, 'phases/phase-01-auth/tasks.md', "- [ ] replace `$&` and $$ and $' here\n");
  commitAll(root);
  assert.equal(cli(root, 'allow', 'mine').code, 0);
  const r = await cliAsync(root, 'review', 'docs');
  assert.equal(r.code, 0, r.err);
  const reviews = readdirSync(join(root, '.phaseproof/reviews')).filter((name) =>
    /mine/.test(name),
  );
  assert.equal(reviews.length, 1);
  const text = readFileSync(join(root, '.phaseproof/reviews', `${reviews[0]}`), 'utf8');
  assert.ok(text.includes("replace `$&` and $$ and $' here"), text.slice(0, 400));
});

test('a program that is over no longer listens for the end of the run', async (t) => {
  const abort = new AbortController();
  const added = t.mock.method(abort.signal, 'addEventListener');
  const removed = t.mock.method(abort.signal, 'removeEventListener');
  const options = { cwd: tempProject(t), env: process.env, signal: abort.signal };
  assert.equal((await runProgram(process.execPath, ['-e', ''], options)).status, 0);
  assert.equal(added.mock.callCount(), 1);
  assert.deepEqual(
    removed.mock.calls[0]?.arguments.slice(0, 2),
    added.mock.calls[0]?.arguments.slice(0, 2),
  );
});

test('the files that hold keys are removed for every phase, and nothing else is', (t) => {
  const root = tempProject(t);
  removeComposeFiles(root);
  const held = (name: string): string => put(root, `.phaseproof/cache/${name}`, '{}');
  const keys = ['phase-01-sim.compose.json', 'phase-12-sim.compose.json'].map(held);
  const other = held('phase-01-sim.json');
  removeComposeFiles(root);
  assert.deepEqual(
    [...keys, other].map((file) => existsSync(file)),
    [false, false, true],
  );
});

test('a step whose kind is not text is refused', () => {
  const found = (kind: unknown): string =>
    JSON.stringify(
      stepFound(
        { kind, says: 'x' },
        { door: {}, mocks: {}, services: {}, browser: null, isEarlier: () => false },
        { label: 'step 1', isPoll: false },
      ),
    );
  for (const kind of [['run'], ['fault'], 'constructor', 5])
    assert.match(found(kind), /must be one of/);
});

test('a run record that names a file in another folder is refused', (t) => {
  const root = tempProject(t);
  const record = (name: unknown, label: unknown): void => {
    const scenarios = [{ name, steps: [{ label }] }];
    put(
      root,
      '.phaseproof/runs/sim/a.json',
      JSON.stringify({ seal: {}, scenarios, fingerprint: {}, sim: {} }),
    );
  };
  const load = () => loadRuns(root, { runs: ['a', 'a', 'a'] });
  record('order-placed', '1');
  assert.equal(load().length, 3);
  for (const bad of ['../../secret', '..', 'a/b', 'a\\b']) {
    record(bad, '1');
    assert.throws(load, /the record of run a is missing or damaged/, bad);
    record('order-placed', bad);
    assert.throws(load, /the record of run a is missing or damaged/, bad);
  }
});

test('a damaged approval or check run is said in words', (t) => {
  for (const outside of [true, 'x', [5]]) {
    const root = approved(t);
    edit(root, APPROVAL, (held) => ({ ...held, outside }));
    put(root, '.phaseproof/reviews/phase-01-code.md', 'VERDICT: PASS\n');
    const r = cli(root, 'gate', '01');
    assert.equal(r.code, 1);
    assert.match(r.err, /the approval of this phase is damaged/, JSON.stringify(outside));
  }
  const root = approved(t);
  for (const run of [{}, { results: 'x' }, { results: [null] }, { results: 5 }]) {
    put(root, '.phaseproof/runs/phase-01-checks.json', JSON.stringify(run));
    assert.match(cli(root, 'status').out, /checks\s+failing/, JSON.stringify(run));
  }
});

// Every record of a hooks file, at any depth, with the damage written over it.
const damagedHooks = (value: unknown, damage: object): unknown => {
  if (Array.isArray(value)) return value.map((item) => damagedHooks(item, damage));
  if (!isRecord(value)) return value;
  const inner = Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, damagedHooks(item, damage)]),
  );
  return inner['kind'] === 'hooks' ? { ...inner, ...damage } : inner;
};

test('a damaged record of an installed tool is named, and uninstall then takes nothing out', (t) => {
  for (const damage of [{ at: 5 }, { existed: true, before: 5 }]) {
    const root = gitProject(t);
    assert.equal(cli(root, 'install', 'codex').code, 0);
    edit(root, '.phaseproof/approvals/hosts.json', (held) => damagedHooks(held, damage));
    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf8');
    assert.match(cli(root, 'status').out, /hosts\s+codex, NOT IN PLACE/);
    assert.match(cli(root, 'doctor').out, /FAIL .*hosts\.json cannot be read/);
    const r = cli(root, 'uninstall', 'codex');
    assert.equal(r.code, 1);
    assert.match(r.err, /hosts\.json cannot be read/);
    assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), agents);
    assert.ok(existsSync(join(root, '.codex/hooks.json')));
  }
});

test('the online run and drift say that sim.json is missing instead of crashing', async (t) => {
  const root = tempProject(t);
  const isRefusal = (error: unknown): boolean =>
    error instanceof Error &&
    error.constructor.name === 'SimRefusal' &&
    /sim\.json was not found/.test(error.message);
  assert.throws(() => simDrift(root, [], () => {}), isRefusal);
  await assert.rejects(
    onlineSetup(root, () => {}, { terminal: () => true }),
    isRefusal,
  );
});

const isRoot = process.platform === 'win32' || process.getuid?.() === 0;
test(
  'an install stopped by a file it may not write puts the others back',
  { skip: isRoot && 'file modes are not enforced here' },
  (t) => {
    const root = gitProject(t);
    const rules = put(root, 'AGENTS.md', 'mine\n');
    chmodSync(rules, 0o444);
    const r = cli(root, 'install', 'codex');
    assert.equal(r.code, 1);
    assert.equal(readFileSync(rules, 'utf8'), 'mine\n');
    for (const left of ['.codex', '.agents', '.phaseproof/approvals/hosts.json'])
      assert.equal(existsSync(join(root, left)), false, left);
  },
);

test('an install whose write fails half way puts every file back, and names one it cannot', (t) => {
  const root = gitProject(t);
  put(root, 'AGENTS.md', 'mine\n');
  assert.equal(cli(root, 'install', 'gemini').code, 0);
  // Without .git, where git may still be tidying up after the commit.
  const held = (): string =>
    readdirSync(root)
      .filter((name) => name !== '.git')
      .map((name) =>
        name.includes('.md')
          ? readFileSync(join(root, name), 'utf8')
          : `${name}\n${readAll(join(root, name))}`,
      )
      .join('\n');
  const before = held();
  const saved = parsed(readFileSync(join(root, HOSTS), 'utf8'), isRecord);
  const hosts = checked(saved['hosts'], isRecord);
  const install = { host: 'codex', files: planFor(root, 'codex'), hosts } as const;
  const emptied = (file: string): never => {
    writeFileSync(file, '');
    throw new Error('the disk is full');
  };
  const targets = [...install.files.map(({ path }) => path), HOSTS];
  for (const target of targets) {
    const failed: string[] = [];
    const failsOnce = (file: string, text: string): void => {
      if (failed.length || file !== join(root, target)) return writeFileSync(file, text);
      failed.push(file);
      emptied(file);
    };
    assert.throws(
      () => writeHost(root, install, failsOnce),
      /the disk is full\. Everything written so far was put back/,
      target,
    );
    assert.equal(held(), before, target);
  }
  const failsAlways = (file: string, text: string): void =>
    file === join(root, HOSTS) ? emptied(file) : writeFileSync(file, text);
  assert.throws(
    () => writeHost(root, install, failsAlways),
    /could not be put back: .*hosts\.json$/,
  );
  assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), 'mine\n');
  assert.equal(existsSync(join(root, '.codex')), false);
  const first = gitProject(t);
  rmSync(join(first, '.phaseproof/approvals'), { recursive: true, force: true });
  const inFirst = { ...install, files: planFor(first, 'codex'), hosts: {} };
  const failsLast = (file: string, text: string): void =>
    file === join(first, HOSTS) ? assert.fail('full') : writeFileSync(file, text);
  assert.throws(() => writeHost(first, inFirst, failsLast), /was put back/);
  assert.equal(existsSync(join(first, '.phaseproof/approvals')), false);
});
