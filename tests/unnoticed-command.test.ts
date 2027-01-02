// Phase 18, section 4: the arguments and words of `unnoticed`, and what a run leaves behind.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { unchangedWords } from '../src/cli/affected-words';
import { unnoticedArgs } from '../src/cli/unnoticed-args';
import { entryOf } from '../src/cli/unnoticed-entries';
import { unnoticedReport, type Findings } from '../src/cli/unnoticed-report';
import { noTestCommand, runFailed, runRefusal } from '../src/cli/unnoticed-words';
import type { RunRefusal } from '../src/cli/unnoticed-words';
import { EMPTY_LOOK, type Look, type Part, type SourceFile, type Tried } from '../src/unnoticed';
import { pluginFile } from '../src/phase/io';
import { quietly } from '../src/unnoticed/io/converter';
import { commandEnv, runCommand } from '../src/unnoticed/io/runner';
import { failureOf } from '../src/unnoticed/output';
import { cliAsync, git, gitProject, put, tempProject, waitFor } from './helpers';

const NONE = { base: null, test: null, then: null, setup: null, minutes: 10 };

test('the arguments are read in any order', () => {
  assert.deepEqual(unnoticedArgs([]), { ok: true, asked: NONE });
  assert.deepEqual(unnoticedArgs(['--test', 'node t.js', 'HEAD~1', '--minutes', '0.0001']), {
    ok: true,
    asked: { ...NONE, base: 'HEAD~1', test: 'node t.js', minutes: 0.0001 },
  });
  assert.deepEqual(unnoticedArgs(['--then', 'npm test', '--setup', 'npm ci']), {
    ok: true,
    asked: { ...NONE, then: 'npm test', setup: 'npm ci' },
  });
});

test('arguments that cannot be meant are refused by name', () => {
  const problem = (...args: string[]): string => {
    const parsed = unnoticedArgs(args);
    return parsed.ok ? '' : parsed.problem;
  };
  assert.match(problem('--stat'), /no option "--stat"/);
  assert.match(problem('--test'), /--test needs a value/);
  assert.match(problem('--test', ' '), /--test needs a value/);
  assert.match(problem('--test', '--then', 'x'), /--test needs a value/);
  assert.match(problem('--then', 'a', '--then', 'b'), /--then is given twice/);
  assert.match(problem('a', 'b'), /only one base/);
  for (const minutes of ['0', '-1', 'ten', 'Infinity']) {
    assert.match(problem('--minutes', minutes), /--minutes/, minutes);
  }
});

const part = (at: Partial<Part>): Part => ({
  line: 1,
  endLine: 1,
  start: 0,
  end: 1,
  replacement: '',
  kind: 'lines',
  ...at,
});

const fileOf = (current: string, parts: readonly Part[]): SourceFile => ({
  path: 'src/a.js',
  from: null,
  kind: 'changed',
  base: 'x',
  current,
  parts,
  leftOut: [],
});

const triedOf = (answer: Tried['answer'], at: Partial<Part> = {}, current = 'a();\n'): Tried => ({
  file: fileOf(current, [part(at)]),
  part: part(at),
  answer,
  isQuickOnly: false,
});

test('an entry shows where the part is and its first lines', () => {
  const current = 'x\n  if (a) {\n\tb();\n    c();\n    d();\n  }\n';
  const entry = entryOf(triedOf({ result: 'unnoticed' }, { line: 2, endLine: 6 }, current));
  assert.equal(entry, '  src/a.js:2\n      if (a) {\n      b();\n        c();\n      ...');
});

test('a part that only took lines out shows those, not what is there now', () => {
  const removed = { line: 1, start: 4, end: 4, replacement: '  guard(a);\n' };
  const entry = entryOf(triedOf({ result: 'unnoticed' }, removed, 'f();\ng();\n'));
  assert.equal(entry, '  src/a.js:1\n      - guard(a);');
});

test('nothing in a line of code can drive the terminal, and a long one is cut', () => {
  const entry = entryOf(
    triedOf({ result: 'unnoticed' }, {}, `a("\u001b[2J");//${'x'.repeat(200)}`),
  );
  assert.equal(entry.includes('\u001b'), false);
  assert.match(entry, /x\.\.\.$/);
});

test('an inconclusive entry says why', () => {
  const why = { kind: 'export-other', path: 'src/rate.js' } as const;
  const entry = entryOf(triedOf({ result: 'inconclusive', why }));
  assert.match(entry, /why: another file lost an export .*: src\/rate\.js/);
});

const findings = (look: Partial<Look>, more: Partial<Findings> = {}): Findings => ({
  look: { ...EMPTY_LOOK, ...look },
  files: [fileOf('a();\n', [part({})])],
  deleted: 0,
  notLooked: 0,
  hasUncheckedTypes: false,
  since: 'HEAD',
  startsAt: null,
  asked: NONE,
  warned: [],
  ...more,
});

test('the results come in order, then the counts', () => {
  const tried = [
    triedOf({ result: 'not-tried' }),
    triedOf({ result: 'noticed' }),
    triedOf({ result: 'inconclusive', why: { kind: 'syntax' } }),
    triedOf({ result: 'not-loaded' }),
    triedOf({ result: 'unnoticed' }),
  ];
  const report = unnoticedReport(findings({ tried }));
  const order = ['UNNOTICED', 'NOT LOADED', 'INCONCLUSIVE', 'NOT TRIED', '1 noticed, '];
  const places = order.map((start) => report.indexOf(`\n${start}`));
  assert.deepEqual(
    places,
    [...places].sort((left, right) => left - right),
  );
  assert.ok(places.every((place) => place >= 0));
  assert.match(report, /^1 noticed, 1 unnoticed, 1 inconclusive, 1 not loaded, 1 not tried$/m);
});

test('the lines that only some runs need', () => {
  const report = unnoticedReport(
    findings(
      {
        tried: [
          { ...triedOf({ result: 'unnoticed' }), isQuickOnly: true },
          triedOf({ result: 'not-loaded' }),
        ],
        second: { state: 'failed', reason: 'tests-late' },
        hasSkippedTests: true,
        suggestsNoWatchman: true,
      },
      {
        hasUncheckedTypes: true,
        startsAt: '/work/shop',
        notLooked: 2,
        asked: { ...NONE, test: 'jest' },
        warned: [{ option: '--then', steps: { checkers: ['eslint'], unreadable: [] } }],
      },
    ),
  );
  assert.match(report, /seen by the quick tests only/);
  assert.match(report, /second look failed[^\n]*10 minutes/);
  assert.match(report, /skipped tests/);
  assert.match(report, /--no-watchman/);
  assert.match(report, /--setup/);
  assert.match(report, /full tests may read them/);
  assert.match(report, /may change only types/);
  assert.match(report, /Paths start at \/work\/shop/);
  assert.match(report, /2 changed files not looked at/);
  assert.match(report, /the --then command also runs eslint.*with --then/);
  assert.match(report, /Add --then/);
});

test('a skipped second look and a time limit before any part are said', () => {
  const tried = [triedOf({ result: 'not-tried' })];
  const over = unnoticedReport(findings({ tried, isOverBeforeAny: true }));
  assert.match(over.split('\n')[0] ?? '', /time limit was over.*--test.*--minutes/);
  const skipped = unnoticedReport(findings({ second: { state: 'skipped-time' } }));
  assert.match(skipped, /second look was skipped/);
});

test('with no part it says there is nothing to try, and counts what was set aside', () => {
  const report = unnoticedReport(findings({}, { files: [], deleted: 2 }));
  assert.match(report, /^Nothing to try\..*\n2 deleted files were not tried\.$/);
});

const refusal = (reason: RunRefusal, tail = '', hasSetup = false, startsAt = ''): string =>
  runRefusal({ reason, tail, hasSetup, startsAt: startsAt === '' ? null : startsAt });

test('each refusal of a run says what to do next', () => {
  const fails = refusal('tests-fail', 'boom\n');
  assert.match(fails, /boom\n\n[\s\S]*not a git repository/);
  assert.match(fails, /--setup[\s\S]*install as well[\s\S]*--test/);
  assert.doesNotMatch(fails, /not in the folder you are in/);
  assert.match(refusal('tests-fail', 'boom', true), /Check your --setup command/);
  assert.match(refusal('tests-late'), /quicker command with --test/);
  assert.match(refusal('tests-late', '\n'), /\(it printed nothing\)/);
  assert.match(refusal('setup-fails', '', true), /Fix the command[\s\S]*install as well/);
  assert.match(refusal('setup-late', '', true), /quicker command with --setup/);
  assert.match(runFailed(new Error('ENOSPC: no space\nat x')), /\(ENOSPC: no space\).*run this/);
});

test('from a folder below the project, a refusal says where the command ran', () => {
  assert.match(refusal('tests-fail', 'x', false, '/work/shop'), /ran in \/work\/shop, not in/);
  assert.match(noTestCommand('/work/shop'), /no test command[\s\S]*in \/work\/shop[\s\S]*--test/);
});

test('the path of the removed copy is left out of a reason', () => {
  for (const path of [
    '/private/var/folders/0c/abc/T/pp-Ab12_z/c/src/old.js',
    'file:///tmp/pp-Ab12_z/c/src/old.js',
    'C:\\Users\\r\\Temp\\pp-Ab12_z\\c\\src/old.js',
  ]) {
    const why = { kind: 'load', line: `Error: Cannot find module '${path}'` } as const;
    const entry = entryOf(triedOf({ result: 'inconclusive', why }));
    assert.match(entry, /Cannot find module 'src\/old\.js'/, path);
  }
});

const inProject = async (root: string): Promise<{ code: number; err: string }> =>
  cliAsync(root, 'unnoticed');

test('it refuses in a repository without commits, and when the approval base is gone', async (t) => {
  const empty = tempProject(t);
  git(empty, 'init', '-q');
  const first = await inProject(empty);
  assert.equal(first.code, 1);
  assert.match(first.err, /no commit yet[\s\S]*Commit once/);

  const gone = gitProject(t);
  put(gone, '.phaseproof/state.json', '{"phase":"01"}');
  put(gone, '.phaseproof/approvals/phase-01.json', `{"phase":"01","base":"${'0'.repeat(40)}"}`);
  const second = await inProject(gone);
  assert.equal(second.code, 1);
  assert.match(second.err, /commit this phase started on is not in this repository[\s\S]*git log/);
});

test('nothing changed is said in the words of affected', () => {
  const words = unchangedWords('the last commit', { isBelowTop: false, lastCommit: 'there' });
  assert.match(words, /^Nothing changed since the last commit, so there is nothing to check\./);
  assert.match(words, /HEAD~1/);
});

test("only the warning about Node's type stripping is kept out", () => {
  const seen: unknown[] = [];
  const emit = process.emitWarning;
  Reflect.set(process, 'emitWarning', (warning: unknown) => seen.push(warning));
  try {
    const strip = quietly((source) => {
      process.emitWarning('stripTypeScriptTypes is an experimental feature');
      process.emitWarning('something else');
      return source;
    });
    assert.equal(strip('code'), 'code');
    process.emitWarning('stripTypeScriptTypes afterwards');
  } finally {
    Reflect.set(process, 'emitWarning', emit);
  }
  assert.deepEqual(seen, ['something else', 'stripTypeScriptTypes afterwards']);
});

// The child is in the group of the command and holds nothing of its output, as a server would.
const LEAVE = `node -e "const c = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); c.unref(); console.log('left ' + c.pid)"`;

const pidIn = (output: string): number => Number(/left (\d+)/.exec(output)?.[1]);

const isAlive = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    assert.ok(error instanceof Error);
    return false;
  }
};

// Windows cannot find the children of a process that has already ended.
const noGroups = process.platform === 'win32' ? 'no process groups on Windows' : false;

test(
  'what a command leaves running is gone when its run is over',
  { skip: noGroups },
  async (t) => {
    const folder = tempProject(t);
    const env = commandEnv({ top: folder, folder, temp: folder });
    const signal = new AbortController().signal;
    const run = await runCommand({ command: LEAVE, cwd: folder, env, limitMs: 30_000, signal });
    assert.equal(run.code, 0, run.output);
    const pid = pidIn(run.output);
    assert.ok(pid > 0, run.output);
    t.after(() => {
      if (isAlive(pid)) process.kill(pid, 'SIGKILL');
    });
    await waitFor(() => !isAlive(pid), 5000, 'the end of the process left behind');
  },
);

// The gate starts run-check without the last word, and keeps what a command leaves.
test('run-check leaves it running when it is not asked to stop it', { skip: noGroups }, () => {
  const runner = pluginFile('scripts', 'lib', 'run-check.mjs');
  const run = spawnSync(process.execPath, [runner, LEAVE, '30000'], { encoding: 'utf8' });
  const pid = pidIn(run.stdout);
  assert.ok(pid > 0, run.stderr);
  try {
    assert.equal(isAlive(pid), true);
  } finally {
    process.kill(pid, 'SIGKILL');
  }
});

// Node prints the line of its own source that threw above the message.
test("the reason shown is the message, not Node's line that threw it", () => {
  const output = [
    'throw new ERR_MODULE_NOT_FOUND(',
    "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/work/src/old.js'",
  ].join('\n');
  const found = failureOf(output, new Set(), new Set());
  assert.match(found?.line ?? '', /^Error \[ERR_MODULE_NOT_FOUND\]/);
  const only = failureOf('throw new ERR_MODULE_NOT_FOUND(', new Set(), new Set());
  assert.equal(only?.kind, 'load');
});
