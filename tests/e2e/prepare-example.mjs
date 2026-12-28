// node tests/e2e/prepare-example.mjs <name> [--patch <file>] [--proof] [--changes <scenario>] [--bust]   print the path of a prepared copy
// node tests/e2e/prepare-example.mjs --clean <path>                      remove one
// Test tooling. It approves a phase in a throwaway copy, so it refuses any folder outside the system temp directory.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isMain } from '../is-main.mjs';

const SCRIPT = fileURLToPath(new URL('../../scripts/phaseproof.mjs', import.meta.url));
const EXAMPLES = fileURLToPath(new URL('../../examples/', import.meta.url));
const PREFIX = 'phaseproof-example-';
const TEST_FILES = { orders: 'test/orders.test.mjs', chat: 'test/chat.test.mjs' };
const PASS = 'VERDICT: PASS\n\n## Findings\n- [minor] README.md:1 prepared copy, review written by prepare-example\n';

export const inTmp = (dir) => {
  try {
    const rel = relative(realpathSync(tmpdir()), realpathSync(dir));
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
  } catch {
    return false;
  }
};

export const exampleNames = () => readdirSync(EXAMPLES, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name in TEST_FILES).map((e) => e.name);

function run(cwd, cmd, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('CLAUDE')));
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed in ${cwd}: ${(r.stderr || r.stdout).trim()}`);
  return r.stdout;
}

const pp = (cwd, ...args) => run(cwd, process.execPath, [SCRIPT, ...args]);

export function prepare(name, { patch, proof = false, changes, bust = false } = {}) {
  if (!exampleNames().includes(name)) throw new Error(`unknown example "${name}"; known: ${exampleNames().join(', ')}`);
  const source = join(EXAMPLES, name);
  const patchFile = patch ? resolve(source, patch) : null;
  if (patchFile && (relative(source, patchFile).startsWith('..') || !existsSync(patchFile))) throw new Error(`patch ${patch} is not a file inside examples/${name}`);

  const dir = realpathSync(mkdtempSync(join(tmpdir(), PREFIX)));
  if (!inTmp(dir)) throw new Error(`${dir} is not under the system temp directory`);
  cpSync(source, dir, { recursive: true, filter: (src) => basename(src) !== 'node_modules' });

  if (bust) {
    const file = join(dir, 'Dockerfile');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^(FROM .*)$/m, `$1\nRUN echo ${randomUUID()}`));
  }
  if (proof && !existsSync(join(dir, 'sim'))) {
    const home = { title: 'home page', why: 'the page is what a visitor sees first', manual: ['Open the page in a browser.'], steps: [{ kind: 'request', says: 'The page answers.', method: 'GET', path: '/', expect: { status: 200 } }] };
    mkdirSync(join(dir, 'sim/scenarios'), { recursive: true });
    writeFileSync(join(dir, 'sim/sim.json'), `${JSON.stringify({ version: 1, name, services: { [name]: { health: 'healthcheck' } }, door: { [name]: 3000 } })}\n`);
    writeFileSync(join(dir, 'sim/scenarios/home.json'), `${JSON.stringify(home)}\n`);
  }
  const git = (...args) => run(dir, 'git', args);
  git('init', '-q');
  for (const [k, v] of [['user.email', 'prepare@example.com'], ['user.name', 'prepare'], ['commit.gpgsign', 'false']]) git('config', k, v);
  git('add', '-A');
  git('commit', '-q', '-m', `example: ${name}`);

  const test = TEST_FILES[name];
  pp(dir, 'init', '--check', `node --test ${test}`);
  mkdirSync(join(dir, 'phases/phase-01-demo'), { recursive: true });
  writeFileSync(join(dir, 'phases/phase-01-demo/scope.md'), [
    '# Phase 01 - demo', '', `**Goal:** a prepared copy of the ${name} example.`, '', '**Done when:** its tests pass.', '',
    `**Locked tests:** ${test}`, '', `**Gate runs:** node --test ${test}`, '', ...(proof ? ['**Proof:** required', ''] : []), ...(changes ? [`**Changes behaviour:** ${changes}`, ''] : []),
  ].join('\n'));
  writeFileSync(join(dir, 'phases/phase-01-demo/tasks.md'), '# Phase 01 tasks\n\n- [ ] keep the tests passing\n');
  mkdirSync(join(dir, '.phaseproof/reviews'), { recursive: true });
  writeFileSync(join(dir, '.phaseproof/reviews/phase-01-docs.md'), PASS);
  pp(dir, 'approve', '01');

  if (patchFile) {
    git('apply', '--index', patchFile);
    git('commit', '-q', '-m', `planted: ${basename(patchFile)}`);
  }
  return dir;
}

export function clean(dir) {
  if (!basename(dir).startsWith(PREFIX) || !inTmp(dir)) throw new Error(`refusing to remove ${dir}: not a prepared copy under the system temp directory`);
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

function flagsOf(argv, opts) {
  if (!argv.length) return opts;
  const [a, value, ...rest] = argv;
  if (a === '--proof' || a === '--bust') return flagsOf(argv.slice(1), { ...opts, [a.slice(2)]: true });
  if (a === '--patch' || a === '--clean' || a === '--changes') {
    if (!value) throw new Error(`${a} needs a value`);
    return flagsOf(rest, { ...opts, [a.slice(2)]: value });
  }
  if (a.startsWith('--') || opts.name) throw new Error(`unexpected argument ${a}`);
  return flagsOf(argv.slice(1), { ...opts, name: a });
}

export function parseArgs(argv) {
  const opts = flagsOf(argv, { name: null, patch: null, proof: false, clean: null });
  if (!opts.name && !opts.clean) throw new Error('usage: prepare-example.mjs <name> [--patch <file>] [--proof] [--changes <scenario>] [--bust] | --clean <path>');
  return opts;
}

if (isMain(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.clean) clean(resolve(opts.clean));
    else console.log(prepare(opts.name, { patch: opts.patch, proof: opts.proof, changes: opts.changes, bust: opts.bust }));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
