import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ownerAction } from './internals/lib/owner.mjs';
import { visibleText } from './internals/kernel/index.mjs';
import { loadRuns } from './internals/proof/index.mjs';
import { onlineSetup } from './internals/lib/sim/online.mjs';
import { runProgram } from './internals/sim/environment.mjs';
import { removeComposeFiles } from './internals/sim/run.mjs';
import { simDrift } from './internals/lib/sim/drift.mjs';
import { stepFound } from './internals/sim/scenarios.mjs';
import { judge } from './internals/lib/decide.mjs';
import { cli, cliAsync, commitAll, fakeTool, gitProject, put, tempProject } from './helpers';

// Installed hooks have a time limit, and one that runs out of it lets the call through.
const isQuick = (run: () => void): boolean => {
  const from = performance.now();
  run();
  return performance.now() - from < 5000;
};

const nested = (levels: number): string => `${'['.repeat(levels)}${']'.repeat(levels)}`;
const CONFIG = '.phaseproof/config.json';
const APPROVAL = '.phaseproof/approvals/phase-01.json';

const isWriteAllowed = (root: string): boolean => judge({ root, write: ['src/a.js'] }).allow;

const approved = (t: unknown): string => {
  const root = gitProject(t);
  assert.equal(cli(root, 'approve', '01').code, 0);
  return root;
};

const edit = (root: string, file: string, change: (held: Record<string, unknown>) => object): void => {
  put(root, file, JSON.stringify(change(JSON.parse(readFileSync(join(root, file), 'utf8')))));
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

test('a scope full of comments inside comments is read in time', () => {
  const deep = `${'<!'.repeat(75_000)}<!---->${'---->'.repeat(75_000)}`;
  assert.ok(isQuick(() => visibleText(`a${deep}b`)));
});

test('an owner-only action behind a long run of the same words is found in time', () => {
  const padding = 'node phaseproof.mjs sim '.repeat(20_000);
  assert.ok(isQuick(() => assert.equal(ownerAction(padding), null)));
  assert.ok(isQuick(() => assert.equal(ownerAction(`${padding}; node phaseproof.mjs sim run --online`), 'sim run --online')));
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
  const root = gitProject(t, { providers: { x: { kind: 'constructor' }, y: { kind: 'toString' }, z: { kind: ['http'] } } });
  for (const name of ['x', 'y', 'z']) assert.match(cli(root, 'allow', name).err, /is not a kind\. Use "http" or "command"/);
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
  const script = put(tool.dir, 'echo.cjs', "process.stdout.write('VERDICT: PASS\\n\\n' + process.argv[2]);");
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
  const reviews = readdirSync(join(root, '.phaseproof/reviews')).filter((name) => /mine/.test(name));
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
  assert.deepEqual(removed.mock.calls[0]?.arguments.slice(0, 2), added.mock.calls[0]?.arguments.slice(0, 2));
});

test('the files that hold keys are removed for every phase, and nothing else is', (t) => {
  const root = tempProject(t);
  removeComposeFiles(root);
  const held = (name: string): string => put(root, `.phaseproof/cache/${name}`, '{}');
  const keys = ['phase-01-sim.compose.json', 'phase-12-sim.compose.json'].map(held);
  const other = held('phase-01-sim.json');
  removeComposeFiles(root);
  assert.deepEqual([...keys, other].map((file) => existsSync(file)), [false, false, true]);
});

test('a step whose kind is not text is refused', () => {
  const found = (kind: unknown): string =>
    JSON.stringify(stepFound({ kind, says: 'x' }, { isEarlier: () => false } as never, { label: 'step 1', isPoll: false }));
  for (const kind of [['run'], ['fault'], 'constructor', 5]) assert.match(found(kind), /must be one of/);
});

test('a run record that names a file in another folder is refused', (t) => {
  const root = tempProject(t);
  const record = (name: unknown, label: unknown): void => {
    const scenarios = [{ name, steps: [{ label }] }];
    put(root, '.phaseproof/runs/sim/a.json', JSON.stringify({ seal: {}, scenarios, fingerprint: {}, sim: {} }));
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

test('a damaged record of an installed tool is named, and uninstall then takes nothing out', (t) => {
  for (const damage of [{ at: 5 }, { existed: true, before: 5 }]) {
    const root = gitProject(t);
    assert.equal(cli(root, 'install', 'codex').code, 0);
    edit(root, '.phaseproof/approvals/hosts.json', (held) =>
      JSON.parse(JSON.stringify(held), (_key, value) => (value?.kind === 'hooks' ? { ...value, ...damage } : value)),
    );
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
    error instanceof Error && error.constructor.name === 'SimRefusal' && /sim\.json was not found/.test(error.message);
  assert.throws(() => simDrift(root, [], () => {}), isRefusal);
  await assert.rejects(onlineSetup(root, () => {}, { terminal: () => true }), isRefusal);
});

const isRoot = process.platform === 'win32' || process.getuid?.() === 0;
test('an install stopped by a file it may not write puts the others back', { skip: isRoot && 'file modes are not enforced here' }, (t) => {
  const root = gitProject(t);
  const rules = put(root, 'AGENTS.md', 'mine\n');
  chmodSync(rules, 0o444);
  const r = cli(root, 'install', 'codex');
  assert.equal(r.code, 1);
  assert.equal(readFileSync(rules, 'utf8'), 'mine\n');
  for (const left of ['.codex', '.agents', '.phaseproof/approvals/hosts.json']) assert.equal(existsSync(join(root, left)), false, left);
});
