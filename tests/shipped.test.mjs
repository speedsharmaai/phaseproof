// The golden test: the files that ship, started as Claude Code and a terminal start them, against what 1.0.3 answered.
// It imports nothing from phaseproof. Cases and recordings are under tests/fixtures/shipped/.
// To write the recordings on purpose: PHASEPROOF_RECORD=1 node --test tests/shipped.test.mjs (refused in CI).
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { FIXTURES, WINDOWS, makeBox, makeShared } from './fixtures/shipped/lib/sandbox.mjs';
import { makeMasker, repeated } from './fixtures/shipped/lib/mask.mjs';
import { sent } from './fixtures/shipped/lib/reviewer-server.mjs';
import { zipNames } from './fixtures/shipped/lib/snapshot.mjs';
import { block, callsText, joinRecording, recordSteps, splitRecording } from './fixtures/shipped/lib/record.mjs';
import hooks from './fixtures/shipped/cases/hooks.mjs';
import commands from './fixtures/shipped/cases/commands.mjs';
import outside from './fixtures/shipped/cases/outside.mjs';
import sim from './fixtures/shipped/cases/sim.mjs';

const { reviews } = outside;
const GROUPS = { ...hooks, ...commands, ...outside, ...sim };
// Windows cannot start the fake docker: phaseproof refuses a .cmd there, and a script has no first line it reads.
const NEEDS_FAKE_DOCKER = ['sim', 'proof'];

// Which recording hides what. A mask that matches nothing in its recording fails the test.
const HOOK = ['duration', 'project', 'time'];
const MASKS = {
  'hooks-claude': [...HOOK, 'project-key'],
  'hooks-codex': [...HOOK, 'project-key'],
  'hooks-copilot': HOOK,
  'hooks-gemini': HOOK,
  'hooks-antigravity': HOOK,
  commands: ['duration', 'node-version', 'project', 'time'],
  gate: ['duration', 'node-version', 'project', 'time'],
  'run-check': [],
  reviews: ['derived-hash', 'door-port', 'duration', 'node-program', 'out-dir', 'temp', 'time'],
  hosts: ['derived-hash', 'node-version', 'plugin', 'project', 'time'],
  owner: ['derived-hash', 'plugin', 'time'],
  sim: ['door-port', 'duration', 'low-disk', 'node-version', 'project', 'run-id', 'sim-project', 'time'],
  proof: ['derived-hash', 'door-port', 'duration', 'project', 'run-id', 'sim-project', 'temp', 'time'],
};

// These hide what only some machines print, so a run where they match nothing is not a fault. Each has a test of its own.
const OPTIONAL = ['low-disk'];

const RECORD = process.env.PHASEPROOF_RECORD === '1';
const recordingFile = (group) => join(FIXTURES, 'recordings', `${group}.txt`);
const skipped = (group) => WINDOWS && NEEDS_FAKE_DOCKER.includes(group);
const AT_ONCE = Math.max(1, Math.min(4, availableParallelism() - 1));

const since = Date.now();
const fresh = new Set();
const shared = makeShared();
after(() => shared.remove());

const used = new Map(Object.keys(GROUPS).map((group) => [group, new Set()]));
const results = new Map(Object.keys(GROUPS).map((group) => [group, new Map()]));

// The folders and the Node version of this run, wherever a recording still shows one.
const unhidden = (text, base) => [base, basename(base), `Node ${process.versions.node}`].filter((value) => text.includes(value));

async function play(group, { name, prepare, steps }) {
  const box = makeBox(shared);
  try {
    await prepare(box);
    const masker = makeMasker(box, MASKS[group], since);
    const text = await recordSteps(box, steps(box), masker);
    for (const mask of masker.used) used.get(group).add(mask);
    assert.deepEqual(repeated(fresh, masker), [], `${group}: ${name} was given a value that another case had`);
    // A mask left off a list hides nothing, so a folder or a version of this run would be recorded as it stands.
    assert.deepEqual(unhidden(text, shared.base), [], `${group}: ${name} holds a value of this machine`);
    results.get(group).set(name, text);
    return text;
  } finally {
    box.close();
  }
}

test('a recording run is never made in CI', () => {
  assert.ok(!(RECORD && process.env.CI), 'PHASEPROOF_RECORD is refused in CI');
});

const recording = RECORD && !process.env.CI;

describe('shipped files', { concurrency: AT_ONCE }, () => {
  for (const [group, cases] of Object.entries(GROUPS)) {
    if (skipped(group)) continue;
    const stored = existsSync(recordingFile(group)) ? splitRecording(readFileSync(recordingFile(group), 'utf8')) : new Map();
    for (const item of cases) {
      test(`${group}: ${item.name}`, async () => {
        const text = await play(group, item);
        if (recording) return;
        assert.ok(stored.has(item.name), `no recording of "${item.name}" in recordings/${group}.txt`);
        // The file keeps one empty line between cases.
        assert.equal(text.trimEnd(), stored.get(item.name).trimEnd());
      });
    }
  }
});

test('the recordings are written when asked', { skip: !recording }, () => {
  assert.ok(!WINDOWS, 'record on Linux or macOS, where every case runs');
  for (const name of readdirSync(join(FIXTURES, 'recordings'))) rmSync(join(FIXTURES, 'recordings', name));
  for (const [group, cases] of Object.entries(GROUPS)) {
    const done = results.get(group);
    assert.equal(done.size, cases.length, `a case of ${group} failed to run, so nothing is kept for it`);
    writeFileSync(recordingFile(group), joinRecording(cases.map((c) => [c.name, done.get(c.name)])));
  }
});

test('every case has a name of its own and every recording a case', () => {
  for (const [group, cases] of Object.entries(GROUPS)) {
    const names = cases.map((c) => c.name);
    assert.equal(new Set(names).size, names.length, `two cases of ${group} share a name`);
    if (recording || skipped(group)) continue;
    assert.deepEqual([...splitRecording(readFileSync(recordingFile(group), 'utf8')).keys()], names, `recordings/${group}.txt`);
  }
  assert.deepEqual(Object.keys(MASKS).sort(), Object.keys(GROUPS).sort());
  if (!recording) assert.deepEqual(readdirSync(join(FIXTURES, 'recordings')).sort(), Object.keys(GROUPS).map((g) => `${g}.txt`).sort());
});

test('each recording uses exactly the masks listed for it', () => {
  for (const group of Object.keys(GROUPS).filter((g) => !skipped(g))) {
    const needed = (masks) => masks.filter((mask) => !OPTIONAL.includes(mask)).sort();
    assert.deepEqual(needed([...used.get(group)]), needed(MASKS[group]), `masks of ${group}`);
  }
});

test('every command in the help has a case that works and one that is refused', () => {
  const help = splitRecording(readFileSync(recordingFile('commands'), 'utf8')).get('no command prints the help');
  const names = new Set([...help.matchAll(/(?:^\| {3}|<host> \| )([a-z]+)(?=[ \n])/gm)].map((m) => m[1]));
  const all = Object.keys(GROUPS).filter((g) => existsSync(recordingFile(g))).map((g) => readFileSync(recordingFile(g), 'utf8')).join('\n');
  const runs = [...all.matchAll(/^\$ (?:\w+=\S+ )*node (?:scripts|bin)\/phaseproof\.mjs (\S+).*\n(?:stdin\n(?:\|.*\n)*)?exit (\d+)/gm)];
  assert.ok(names.size >= 20, 'the help was read');
  for (const name of names) {
    const codes = runs.filter((m) => m[1] === name).map((m) => m[2]);
    assert.ok(codes.includes('0'), `${name} has no case that works`);
    assert.ok(codes.some((code) => code !== '0'), `${name} has no refused case`);
  }
});

// The hiding itself. A mask that hid too much would let a changed answer pass.
const STUB = { shared: { bin: '/stub/bin', plugin: '/stub/plugin' }, project: '/stub/case/project', temp: '/stub/case/temp', root: '/stub/case' };
const textFile = (text) => new Map([['file', { text }]]);
const hashOf = (text) => createHash('sha256').update(text).digest('hex');

test('a value met twice gets the same mask, and another value another one', () => {
  const { mask } = makeMasker(STUB, ['sim-project'], Date.now());
  assert.equal(mask('pp-sim-0000aaaa pp-sim-0000bbbb pp-sim-0000aaaa'), 'pp-sim-<sim-project-1> pp-sim-<sim-project-2> pp-sim-<sim-project-1>');
});

test('a mask that the recording does not list hides nothing', () => {
  const { mask, used } = makeMasker(STUB, [], Date.now());
  const text = `/stub/case/project pp-sim-0000aaaa (12 ms) ${new Date().toISOString()}`;
  assert.equal(mask(text), text);
  assert.equal(used.size, 0);
});

test('only a time of this run is hidden', () => {
  const { mask } = makeMasker(STUB, ['time'], Date.now());
  assert.equal(mask(`2026-01-15T10:00:00.000Z ${new Date().toISOString()}`), '2026-01-15T10:00:00.000Z <time>');
});

test('a hash is hidden only when what it was made from differs between runs', () => {
  const masker = makeMasker(STUB, ['derived-hash'], Date.now());
  const moving = '{"at":"/stub/case/project"}';
  const fixed = '{"at":"src"}';
  masker.learn(textFile(moving));
  masker.learn(textFile(fixed));
  assert.equal(masker.mask(`${hashOf(moving)} ${hashOf(fixed)}`), `<derived-hash-1: file text of file> ${hashOf(fixed)}`);
});

test('two forms of one file get different masks', () => {
  const masker = makeMasker(STUB, ['derived-hash'], Date.now());
  const text = `{\n  "at": "/stub/case/project"\n}\n`;
  masker.learn(textFile(text));
  assert.equal(
    masker.mask(`${hashOf(text)} ${hashOf(JSON.stringify(JSON.parse(text)))}`),
    '<derived-hash-1: file text of file> <derived-hash-2: compact JSON of file>',
  );
});

test('a list of host names is not read as install records', () => {
  const masker = makeMasker(STUB, ['derived-hash'], Date.now());
  const text = '{"hosts":["gemini"],"at":"/stub/case/project"}';
  masker.learn(textFile(text));
  assert.equal(masker.mask(hashOf(text)), '<derived-hash-1: file text of file>');
});

test('the same hash from two files is named after the same one of them', () => {
  const masker = makeMasker(STUB, ['derived-hash'], Date.now());
  const text = '{"at":"/stub/case/project"}';
  masker.learn(new Map([['b', { text }]]));
  masker.learn(new Map([['a', { text }], ['c', { text }]]));
  assert.equal(masker.mask(hashOf(text)), '<derived-hash-1: file text of a>');
});

const WINDOWS_STUB = { shared: { bin: 'C:\\stub\\bin', plugin: 'C:\\stub\\plugin' }, project: 'C:\\stub\\case\\project', temp: 'C:\\stub\\case\\temp', root: 'C:\\stub\\case' };

test('Windows paths are hidden with single, doubled and quadrupled backslashes, and a trailing separator', () => {
  const { mask } = makeMasker(WINDOWS_STUB, ['plugin', 'project', 'temp', 'node-program', 'out-dir'], Date.now(), { windows: true });
  const cases = [
    [String.raw`C:\stub\plugin\scripts\hook.mjs`, '<plugin>/scripts/hook.mjs'],
    [String.raw`c:\stub\case\project`, '<project>'],
    [String.raw`"plugin": "C:\\stub\\plugin\\",`, '"plugin": "<plugin>/",'],
    [String.raw`C:\stub\plugin` + '\\', '<plugin>/'],
    [String.raw`"node \\\"C:\\\\stub\\\\plugin\\\\scripts\\\\stop.mjs\\\""`, String.raw`"node \\\"<plugin>/scripts/stop.mjs\\\""`],
    [String.raw`"plugin": "C:\\\\stub\\\\plugin\\\\"`, '"plugin": "<plugin>/"'],
    [String.raw`\"C:\stub\case\project\\"`, String.raw`\"<project>/"`],
    [String.raw`"in C:\\stub\\case\\project\nnext"`, String.raw`"in <project>\nnext"`],
    [String.raw`"in C:\\stub\\case\\project\\\nnext"`, String.raw`"in <project>/\nnext"`],
    [String.raw`\"C:\\stub\\case\\project\"`, String.raw`\"<project>\"`],
    [String.raw`C:/stub/case/project/src/a.js`, '<project>/src/a.js'],
    [String.raw`C:\stub\case\temp\phaseproof-out-Ab3_9z\reply.md`, '<temp>/phaseproof-out-<out-dir-1>/reply.md'],
    [String.raw`C:\stub\case\project\node_modules\x\t.js`, '<project>/node_modules/x/t.js'],
    [String.raw`"C:\\stub\\case\\project\\node_modules\nnext"`, String.raw`"<project>/node_modules\nnext"`],
    [String.raw`"C:/stub/case/project\nnext"`, String.raw`"<project>\nnext"`],
    [String.raw`at .phaseproof\approvals\hosts.json`, 'at .phaseproof/approvals/hosts.json'],
    [String.raw`C:\stub\bin\node.exe x`, '<node-program> x'],
  ];
  for (const [input, expected] of cases) assert.equal(mask(input), expected, input);
});

test('the line a full disk adds to doctor is taken out, only when listed and only on a full disk', () => {
  const line = 'warn less than 5 GB of disk is free in /stub/case/project; images and volumes need room\n';
  const masked = (allowed, lowDisk) => makeMasker(STUB, allowed, Date.now(), { lowDisk }).mask(`ok   one\n${line}ok   two\n`);
  assert.equal(masked(['low-disk'], true), 'ok   one\nok   two\n');
  assert.equal(masked(['low-disk'], false), `ok   one\n${line}ok   two\n`);
  assert.equal(masked([], true), `ok   one\n${line}ok   two\n`);
});

test('only a port the test opened is hidden', () => {
  const { mask } = makeMasker({ ...STUB, ports: [54321] }, ['door-port'], Date.now());
  assert.equal(mask('sh 54321 3000 http://127.0.0.1:54321/v1'), 'sh <door-port-1> 3000 http://127.0.0.1:<door-port-1>/v1');
  assert.equal(mask('sh 3000 54321'), 'sh 3000 <door-port-1>');
  assert.equal(mask('sh 4444 127.0.0.1:3000 543210 ab54321'), 'sh 4444 127.0.0.1:3000 543210 ab54321');
});

test('a random id that two cases were given is noticed', () => {
  const seen = new Set();
  const met = (text) => {
    const masker = makeMasker(STUB, ['sim-project', 'run-id'], Date.now());
    masker.mask(text);
    return repeated(seen, masker);
  };
  assert.deepEqual(met('pp-sim-0000aaaa pp-sim-0000aaaa up-11112222'), []);
  assert.deepEqual(met('pp-sim-0000bbbb up-33334444'), []);
  assert.deepEqual(met('pp-sim-0000aaaa up-33334444'), ['run-id 33334444', 'sim-project 0000aaaa']);
});

test('the settings in the record of an allowed reviewer name their hash', () => {
  const masker = makeMasker(STUB, ['derived-hash'], Date.now());
  const text = '{"providers":{"remote":{"settings":{"kind":"http","baseUrl":"x"},"allowedAt":"/stub/case/project"}}}';
  masker.learn(textFile(text));
  assert.equal(masker.mask(hashOf('{"baseUrl":"x","kind":"http"}')), hashOf('{"baseUrl":"x","kind":"http"}'), 'fixed settings have a fixed hash');
  const moving = makeMasker({ ...STUB, ports: [54321] }, ['derived-hash'], Date.now());
  moving.learn(textFile('{"providers":{"remote":{"settings":{"kind":"http","baseUrl":"127.0.0.1:54321"},"allowedAt":"/stub/case/project"}}}'));
  assert.equal(moving.mask(hashOf('{"baseUrl":"127.0.0.1:54321","kind":"http"}')), '<derived-hash-1: provider settings of file>');
});

test('the text sent to a reviewer is written with its own lines, under the rest of the request', () => {
  const body = JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'one\ntwo' }], stream: false });
  assert.equal(sent(body), '{"model":"m","messages":[{"role":"user","content":"(below)"}],"stream":false}\none\ntwo');
});

test('the names in a zip are read from its index', () => {
  const entry = (name) => {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(name.length, 28);
    return Buffer.concat([header, Buffer.from(name)]);
  };
  const index = Buffer.concat([entry('b.png'), entry('a.html')]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(index.length, 12);
  assert.deepEqual(zipNames(Buffer.concat([index, end])), ['a.html', 'b.png']);
});

test('a long argument a fake program was given is written out once', () => {
  const long = 'x'.repeat(300);
  const log = [1, 2].map(() => JSON.stringify({ program: 'docker', args: ['run', long, 'a b'], stdin: '' })).join('\n');
  const text = callsText(log, { mask: (value) => value, sortKey: (value) => value }, new Map());
  assert.equal(text, `calls\n| docker run (long text 1:\n| ${long}\n| ) "a b"\n| docker run (long text 1) "a b"\n`);
});

// Node is a copy in the case folder on Windows, and there the two paths are not compared.
test('a command reviewer is allowed with the path found on PATH and the file it leads to', { skip: WINDOWS }, async () => {
  const box = makeBox(shared);
  try {
    await reviews.find((c) => c.name === 'review by a program, docs then code').prepare(box);
    const run = await box.run('scripts/phaseproof.mjs', { args: ['allow', 'local'] });
    const record = JSON.parse(box.read('.phaseproof/approvals/providers.json')).providers.local;
    assert.equal(record.path, join(shared.bin, 'node'));
    assert.equal(record.resolved, realpathSync(process.execPath));
    assert.ok(run.stdout.includes(`: ${record.path} tools/reviewer.cjs`), run.stdout);
  } finally {
    box.close();
  }
});

// No case on Windows uses the fake docker.
test('the fake docker holds a look at the containers until the start that phaseproof runs beside it', { skip: WINDOWS }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fake-docker-'));
  const env = { ...process.env, FAKE_CALLS: join(dir, 'log'), FAKE_DOCKER_DIR: dir, FAKE_DOCKER_INSPECT: join(FIXTURES, 'sim-inspect.json'), FAKE_DOOR_PORT: '4000' };
  // The fake reads its input to the end, so it is closed at once.
  const docker = async (...args) => {
    const running = promisify(execFile)(process.execPath, [join(FIXTURES, 'fakes', 'docker.cjs'), ...args], { env });
    running.child.stdin.end();
    return (await running).stdout;
  };
  try {
    await docker('compose', '-p', 'pp-sim-0281ab21', 'create');
    await docker('network', 'inspect', 'sealed');
    const look = docker('inspect', 'id-door');
    await sleep(500);
    await docker('compose', 'start');
    assert.equal(JSON.parse(await look)[0].State.Status, 'running');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('calls are sorted, so two that overlapped read the same in either order', () => {
  const plain = { mask: (value) => value, sortKey: (value) => value };
  const call = (word) => JSON.stringify({ program: 'docker', args: [word], stdin: '' });
  assert.equal(callsText(`${call('start')}\n${call('ps')}`, plain, new Map()), callsText(`${call('ps')}\n${call('start')}`, plain, new Map()));
});

test('a folder or the Node version of this run left in a recording is noticed', () => {
  const base = '/stub/tmp/phaseproof-shipped-abc123';
  assert.deepEqual(unhidden('in <project>', base), []);
  assert.deepEqual(unhidden(`in /private${base}/case-1, Node ${process.versions.node}`, base).length, 3);
});

test('spaces and tabs at the end of a line are spelled out, and an empty line is a bare bar', () => {
  assert.equal(block('a  \n\n \t\nb c\r'), '| a\\s\\s\n|\n| \\s\\t\n| b c\\r');
});
