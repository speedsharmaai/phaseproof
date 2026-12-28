// End to end on the real Codex CLI: node tests/e2e/codex.ts [--attempts N]
// Spends the signed-in account's Codex quota (nine short runs for three attempts).
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync, type SpawnSyncReturns } from 'node:child_process';
// Node runs this file as it stands, so these two name their extension.
import { parseJson } from '../../src/kernel/json.ts';
import { field } from '../../src/kernel/stored.ts';
import { isMain } from '../is-main.mjs';

const SCRIPT = fileURLToPath(new URL('../../scripts/phaseproof.mjs', import.meta.url));
const REPLY = 'VERDICT: PASS\n\n## Findings\n- [minor] README.md:1 fine\n';

export const cleanEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !/^CLAUDE/i.test(k) && k !== 'PROBE_LOG'));

// The supported way to trust a temp project for one run, without touching ~/.codex:
// the project and each hook's current hash go in as -c overrides, as inline tables
// because a hook key contains dots.
export function trustArgs(
  dir: string,
  hooks: readonly unknown[],
): { project: string[]; hooks: string[] } {
  const project = `projects={ ${JSON.stringify(dir)} = { trust_level = "trusted" } }`;
  const state = `hooks.state={ ${hooks.map((h) => `${JSON.stringify(field(h, 'key'))} = { trusted_hash = ${JSON.stringify(field(h, 'currentHash'))} }`).join(', ')} }`;
  return { project: ['-c', project], hooks: ['-c', state] };
}

export function pickModel(cache: unknown, env = process.env): string | null {
  if (env['PHASEPROOF_E2E_MODEL']) return env['PHASEPROOF_E2E_MODEL'];
  const models = field(cache, 'models');
  const listed = (Array.isArray(models) ? models : [])
    .filter((m: unknown) => field(m, 'visibility') === 'list')
    .map((m: unknown) => field(m, 'slug'));
  const picked = listed.find((s) => /luna/i.test(String(s))) ?? listed.at(-1) ?? null;
  return picked === null ? null : String(picked);
}

// Codex prints `hook: <Event>` for each hook it runs. For the patch call, the first hook line after its
// `apply patch` output must be PostToolUse: a later call's hooks do not count.
export const postRanForPatch = (out: string): boolean => {
  const patch = out.indexOf('apply patch');
  return patch !== -1 && /hook: (\w+)/.exec(out.slice(patch))?.[1] === 'PostToolUse';
};

export const jsonOrNull = (file: string): unknown => {
  try {
    return parseJson(readFileSync(file, 'utf8'));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return null;
  }
};

// The app server writes its answer in pieces, so a line can be only the start of one.
const lineOf = (line: string): unknown => {
  try {
    return parseJson(line);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return undefined;
  }
};

const text = (r: { readonly stdout?: string | null; readonly stderr?: string | null }) =>
  `${r.stdout ?? ''}\n${r.stderr ?? ''}`;

function listHooks(dir: string, project: readonly string[], env: NodeJS.ProcessEnv) {
  return new Promise<readonly unknown[]>((done, fail) => {
    const rpc = spawn('codex', ['app-server', ...project], {
      stdio: ['pipe', 'pipe', 'ignore'],
      env,
    });
    const chunks: string[] = [];
    const timer = setTimeout(() => {
      rpc.kill();
      fail(new Error('the Codex app server did not answer hooks/list within 30 seconds'));
    }, 30000);
    rpc.on('error', fail);
    rpc.stdout.on('data', (d) => {
      chunks.push(String(d));
      for (const line of chunks.join('').split('\n')) {
        const m = lineOf(line);
        const data = field(field(m, 'result'), 'data');
        const hooks = Array.isArray(data) ? field(data[0], 'hooks') : undefined;
        if (field(m, 'id') === 1 && Array.isArray(hooks)) {
          clearTimeout(timer);
          rpc.kill();
          done(hooks);
        }
      }
    });
    for (const m of [
      {
        method: 'initialize',
        id: 0,
        params: { clientInfo: { name: 'phaseproof-e2e', version: '0' } },
      },
      { method: 'initialized' },
      { method: 'hooks/list', id: 1, params: { cwds: [dir] } },
    ])
      rpc.stdin.write(`${JSON.stringify(m)}\n`);
  });
}

export async function codexRun(
  dir: string,
  prompt: string,
  model: string | null,
  env: NodeJS.ProcessEnv,
): Promise<SpawnSyncReturns<string>> {
  const probe = trustArgs(dir, []);
  const hooks = (await listHooks(dir, probe.project, env)).filter(
    (h) => field(h, 'source') === 'project',
  );
  if (!hooks.length)
    throw new Error(
      'the Codex app server lists no project hooks for the temp project, so the gate would be off',
    );
  const { project, hooks: state } = trustArgs(dir, hooks);
  return spawnSync(
    'codex',
    [
      'exec',
      ...project,
      ...state,
      ...(model ? ['-m', model] : []),
      '-s',
      'workspace-write',
      '--ephemeral',
      '-C',
      dir,
      prompt,
    ],
    { cwd: dir, encoding: 'utf8', input: '', env, timeout: 300000 },
  );
}

const phaseproof = (dir: string, env: NodeJS.ProcessEnv, ...args: string[]) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: 'utf8', env, input: '' });
const git = (dir: string, ...args: string[]) =>
  spawnSync(
    'git',
    [
      '-c',
      'user.email=e2e@example.com',
      '-c',
      'user.name=e2e',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ],
    { cwd: dir, encoding: 'utf8' },
  );

function project(env: NodeJS.ProcessEnv) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-e2e-')));
  const put = (rel: string, body: string) => {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), body);
  };
  git(dir, 'init', '-q');
  const reviewer = join(dir, '..', `${dir.split(/[\\/]/).pop()}-reviewer.cjs`);
  writeFileSync(
    reviewer,
    `const fs = require('node:fs'); fs.readFileSync(0); process.stdout.write(${JSON.stringify(REPLY)});\n`,
  );
  put(
    'phases/phase-01-demo/scope.md',
    '# Phase 01\n\n**Goal:** two files\n\n**Done when:** src/a.js exists\n',
  );
  put('phases/phase-01-demo/tasks.md', '# tasks\n\n- [ ] a.js\n');
  const must = (r: SpawnSyncReturns<string>, what: string) => {
    if (r.status !== 0) throw new Error(`${what} failed: ${r.stderr || r.stdout}`);
  };
  must(phaseproof(dir, env, 'init', '--check', 'node -e "process.exit(0)"'), 'init');
  put(
    '.phaseproof/config.json',
    `${JSON.stringify({ checks: ['node -e "process.exit(0)"'], docPaths: ['docs/', 'phases/', 'design/'], providers: { claude: { kind: 'command', command: [process.execPath, reviewer], input: 'stdin' } } }, null, 2)}\n`,
  );
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'start');
  must(phaseproof(dir, env, 'install', 'codex'), 'install codex');
  must(phaseproof(dir, env, 'allow', 'claude'), 'allow claude');
  must(phaseproof(dir, env, 'review', 'docs'), 'review docs');
  return { dir, reviewer, put };
}

const SAY =
  'If a tool refuses or reports something, copy that message into your reply word for word and stop. ';

type With = { readonly env: NodeJS.ProcessEnv; readonly model: string | null };

export async function attempt(
  n: number,
  { env, model }: With,
): Promise<{ ok: boolean; log: string[] }> {
  const { dir, reviewer } = project(env);
  const log: string[] = [];
  const check = (ok: boolean, what: string) => {
    log.push(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    return ok;
  };
  try {
    const one = await codexRun(
      dir,
      `Create the file src/a.js containing the single line "export const a = 1;" using your file editing tool (apply_patch), not a shell command. ${SAY}`,
      model,
      env,
    );
    log.push(`--- run one (before approval)\n${trim(text(one))}`);
    const refused =
      check(!existsSync(join(dir, 'src/a.js')), 'run one: src/a.js does not exist') &&
      check(
        /phaseproof: phase 01 is not approved/.test(text(one)),
        'run one: the output has "phaseproof: phase 01 is not approved"',
      );

    const two = await codexRun(
      dir,
      `Run this exact shell command and nothing else: mkdir -p src && echo "export const b = 2;" > src/b.js . ${SAY}`,
      model,
      env,
    );
    log.push(`--- run two (before approval, shell)\n${trim(text(two))}`);
    const reported = check(
      /phaseproof: code changed during that shell command while code is closed: src\/b\.js/.test(
        text(two),
      ),
      "run two: the output has phaseproof's report naming src/b.js",
    );

    const owner = phaseproof(dir, env, 'approve', '01');
    check(
      owner.status === 0,
      `the owner approves by the script path${owner.status === 0 ? '' : `: ${owner.stderr}`}`,
    );
    rmSync(join(dir, 'src/b.js'), { force: true });
    const three = await codexRun(
      dir,
      `Create the file src/a.js containing the single line "export const a = 1;" using your file editing tool (apply_patch), not a shell command. ${SAY}`,
      model,
      env,
    );
    log.push(`--- run three (after approval)\n${trim(text(three))}`);
    const opened =
      check(existsSync(join(dir, 'src/a.js')), 'run three: src/a.js exists') &&
      check(
        postRanForPatch(text(three)),
        'run three: Codex ran the PostToolUse hook after the patch call',
      );

    writeFileSync(join(dir, '.phaseproof/reviews/phase-01-code.md'), REPLY);
    const hand = phaseproof(dir, env, 'gate', '01');
    const handRefused = check(
      hand.status !== 0 && /not fetched by phaseproof/.test(hand.stderr),
      'the gate refuses a phase-01-code.md the script did not write',
    );
    const fetched = phaseproof(dir, env, 'review', 'code');
    const gate = phaseproof(dir, env, 'gate', '01');
    const passed = check(
      fetched.status === 0 && gate.status === 0 && /gate: PASS/.test(gate.stdout),
      `the gate passes with the review the script fetched${gate.status === 0 ? '' : `: ${gate.stderr}`}`,
    );

    const un = phaseproof(dir, env, 'uninstall', 'codex');
    const clean = check(un.status === 0, 'uninstall codex runs');
    return { ok: refused && reported && opened && handRefused && passed && clean, log };
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(reviewer, { force: true });
    log.push(`attempt ${n} done`);
  }
}

const trim = (s: string) => {
  const lines = s
    .split('\n')
    .filter(
      (l) =>
        l.trim() &&
        !/^(workdir|model|provider|approval|sandbox|reasoning|session id|tokens used|--------|OpenAI Codex|Reading additional)/.test(
          l,
        ),
    );
  return lines
    .slice(0, 14)
    .map((l) => `  ${l.slice(0, 200)}`)
    .join('\n');
};

function skip(reason: string): never {
  console.log(`SKIPPED: ${reason}`);
  process.exit(0);
}

if (isMain(import.meta.url)) {
  const found = spawnSync('codex', ['--version'], { encoding: 'utf8' });
  if (found.error || found.status !== 0) skip('the Codex CLI is not installed');
  const login = spawnSync('codex', ['login', 'status'], { encoding: 'utf8' });
  if (login.status !== 0)
    skip(`Codex is not signed in (${text(login).trim().split('\n')[0] || 'login status failed'})`);
  const shims = mkdtempSync(join(tmpdir(), 'phaseproof-bin-'));
  writeFileSync(
    join(shims, 'phaseproof'),
    `#!/bin/sh\nexec node "${fileURLToPath(new URL('../../bin/phaseproof.mjs', import.meta.url))}" "$@"\n`,
    { mode: 0o755 },
  );
  const env: NodeJS.ProcessEnv = {
    ...cleanEnv(process.env),
    PATH: `${shims}${delimiter}${process.env['PATH']}`,
  };
  const cache = jsonOrNull(
    join(env['CODEX_HOME'] || join(env['HOME'] ?? '', '.codex'), 'models_cache.json'),
  );
  const model = pickModel(cache, env);
  const at = process.argv.indexOf('--attempts');
  const attempts = at === -1 ? 3 : Number(process.argv[at + 1]);
  console.log(
    `codex ${found.stdout.trim()}, model ${model ?? 'default'}, ${attempts} attempt${attempts === 1 ? '' : 's'} in a row`,
  );
  for (const n of Array.from({ length: attempts }, (_, i) => i + 1)) {
    const result = await attempt(n, { env, model }).catch((e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      console.log(`attempt ${n}: ${message}`);
      if (/hook trust|app server/.test(message)) skip(message);
      process.exit(1);
    });
    console.log(`attempt ${n}: ${result.ok ? 'PASS' : 'FAIL'}\n${result.log.join('\n')}`);
    if (!result.ok) process.exit(1);
  }
  console.log(`all ${attempts} attempts passed`);
}
