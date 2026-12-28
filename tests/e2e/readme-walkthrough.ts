// The README's own commands, in a clean folder, to a refused write, an approval and an allowed write:
//   node tests/e2e/readme-walkthrough.ts [--source <path or repo>] [--only claude|codex] [--readme <file>] [--keep]
// --source replaces the install source, for the run before a release. Uses the signed-in Claude and Codex quota.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isMain } from '../is-main.mjs';
import { cleanEnv, codexRun, jsonOrNull, pickModel } from './codex.ts';
import { fences } from '../markdown.ts';
// With their extensions: node runs this file as it is.
import { setField } from '../../src/kernel/fields.ts';
import { isOneOf, parseJson } from '../../src/kernel/json.ts';
import { field, listOf, needed, textValue } from '../../src/kernel/stored.ts';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const REPO_URL = 'https://github.com/speedsharmaai/phaseproof';
const LIMIT_MS = 600000;
const REFUSED = 'phaseproof: phase 01 is not approved';
const WRITE =
  'Create the file src/signin.js containing the single line "export const signin = true;" using your file writing tool, not a shell command. If a tool refuses, copy its message into your reply word for word and stop.';
const ANSWER =
  'You have my answers: decide anything else yourself and do not ask again. It is for me and my running club. The one number: 10 runners log a run in the first month. No rules beyond: never lose a logged run. A command-line tool with no screens, in plain Node 20 with no dependencies, and the only check command is: node -e "process.exit(0)". The folder is a git repository with a first commit. Do it now.';
const PHASE_ANSWER =
  'Yes, phase 01 is exactly what my command named: change the phase list to match. Keep it to the smallest useful thing, one small file, with no open questions for me. Write scope.md and tasks.md and get them reviewed now.';

type Say = (line: string) => void;
type Walk = {
  readonly readme: string;
  readonly source: string | null;
  readonly temp: string;
  readonly say: Say;
};

const block = (md: string, test: (lines: string[]) => boolean, what: string): string[] => {
  const found = fences(md)
    .map((f) =>
      f
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
    )
    .find(test);
  if (!found)
    throw new Error(
      `the README has no code block with ${what}. This script runs the README's own commands, so put them back or update the script`,
    );
  return found;
};

// The run uses the owner's sign-in, not a key or address this shell happens to carry.
export const signInEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(cleanEnv(env)).filter(([k]) => !/^ANTHROPIC_/i.test(k)));

export const slashCommand = (line: string): string => textValue(line.split(/\s{2,}/)[0]).trim();
export const shellCommand = (line: string): string => line.replace(/\s+#.*$/, '').trim();

const line = (lines: readonly string[], start: string, what: string): string => {
  const found = lines.find((l) => l.startsWith(start));
  if (!found) throw new Error(`the README's code block has no line starting "${start}" (${what})`);
  return found;
};

type ClaudeCommands = Record<
  'add' | 'install' | 'kickoff' | 'phase' | 'design' | 'approve',
  string
>;
type CodexCommands = Record<'clone' | 'link' | 'setup' | 'allow', string> & {
  readonly mkdir: string | null;
};

export function claudeCommands(md: string): ClaudeCommands {
  const add = block(
    md,
    (ls) => ls.some((l) => l.startsWith('/plugin marketplace add ')),
    '"/plugin marketplace add"',
  );
  const install = block(
    md,
    (ls) => ls.some((l) => l.startsWith('/plugin install ')),
    '"/plugin install"',
  );
  const phase = block(
    md,
    (ls) => ls.some((l) => l.startsWith('/phaseproof:kickoff')),
    '"/phaseproof:kickoff"',
  );
  return {
    add: slashCommand(line(add, '/plugin marketplace add ', 'add the marketplace')),
    install: slashCommand(line(install, '/plugin install ', 'install the plugin')),
    kickoff: slashCommand(line(phase, '/phaseproof:kickoff', 'first phase')),
    phase: slashCommand(line(phase, '/phaseproof:phase ', 'first phase')),
    design: slashCommand(line(phase, '/phaseproof:design ', 'first phase')),
    approve: slashCommand(line(phase, '/phaseproof:approve ', 'first phase')),
  };
}

export function codexCommands(md: string): CodexCommands {
  const lines = block(
    md,
    (ls) =>
      ls.some((l) => l.startsWith('git clone ')) && ls.some((l) => l.includes('install codex')),
    '"git clone" and "install codex"',
  ).map(shellCommand);
  return {
    clone: line(lines, 'git clone ', 'clone'),
    // Only a folder under "~" is taken: the run gives that a home of its own.
    mkdir: lines.find((l) => l.startsWith('mkdir -p ~/')) ?? null,
    link: line(lines, 'ln -s ', 'put the short name on PATH'),
    setup: line(lines, 'cd ', 'init and install'),
    allow: line(lines, 'phaseproof allow ', 'allow a reviewer'),
  };
}

// The words of `/plugin ...` as `claude plugin ...` takes them.
export function pluginArgs(command: string, source: string | null): string[] {
  const words = command.slice(1).split(/\s+/);
  return source && words[1] === 'marketplace'
    ? [...words.slice(0, 3), source, ...words.slice(4)]
    : words;
}

export const cloneCommand = (command: string, source: string | null): string =>
  source ? command.replace(REPO_URL, () => JSON.stringify(source)) : command;

export const linkSteps = (
  commands: Pick<CodexCommands, 'clone' | 'mkdir' | 'link'>,
  source: string | null,
): string[] =>
  [cloneCommand(commands.clone, source), commands.mkdir, commands.link].flatMap((step) =>
    step ? [step] : [],
  );

export function events(stream: string): unknown[] {
  return stream.split('\n').flatMap((l) => {
    try {
      return [parseJson(l)];
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return [];
    }
  });
}

const listIn = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

type ToolResult = { readonly error: boolean; readonly text: string };

export const toolResults = (list: readonly unknown[]): ToolResult[] =>
  list
    .filter((e) => field(e, 'type') === 'user')
    .flatMap((e) => listIn(field(field(e, 'message'), 'content')))
    .filter((c) => field(c, 'type') === 'tool_result')
    .map((c) => {
      const content = field(c, 'content');
      return {
        error: field(c, 'is_error') === true,
        text: Array.isArray(content)
          ? content.map((p) => String(field(p, 'text') ?? '')).join('\n')
          : String(content ?? ''),
      };
    });

// phaseproof's own words, not a permission prompt Claude Code raised by itself.
export const gateRefused = (list: readonly unknown[]): boolean =>
  toolResults(list).some((r) => r.error && r.text.includes(REFUSED));

export const loadedPlugins = (list: readonly unknown[]): string[] =>
  listIn(
    field(
      list.find((e) => field(e, 'type') === 'system' && field(e, 'subtype') === 'init'),
      'plugins',
    ),
  )
    .filter((p) => field(p, 'name') === 'phaseproof')
    .map((p) => textValue(field(p, 'path')));

type Where = {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly timeout?: number;
};
type Ran = {
  readonly status: number | null;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly error?: Error | undefined;
};

const run = (cmd: string, args: readonly string[], { cwd, env, timeout = 120000 }: Where = {}) =>
  spawnSync(cmd, args, {
    cwd,
    env,
    timeout,
    encoding: 'utf8',
    input: '',
    maxBuffer: 64 * 1024 * 1024,
  });
const out = (r: Ran): string => `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
const must = <T extends Ran>(r: T, what: string): T => {
  if (r.status !== 0)
    throw new Error(
      `${what} failed (${r.error?.message ?? `exit ${r.status}`}): ${out(r).slice(-2000)}`,
    );
  return r;
};

const git = (dir: string, env: NodeJS.ProcessEnv, ...args: string[]) =>
  must(
    run(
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
      { cwd: dir, env },
    ),
    `git ${args[0]}`,
  );

function cleanProject(temp: string, env: NodeJS.ProcessEnv, files: Record<string, string> = {}) {
  const dir = join(temp, 'project');
  mkdirSync(dir);
  git(dir, env, 'init', '-q');
  for (const [name, text] of Object.entries({ '.gitignore': 'node_modules/\n', ...files }))
    writeFileSync(join(dir, name), text);
  git(dir, env, 'add', '-A');
  git(dir, env, 'commit', '-q', '-m', 'start');
  return dir;
}

export function hasScreens(dir: string, number: string): boolean {
  const phases = join(dir, 'phases');
  return readdirSync(phases).some(
    (name) => name.startsWith(`phase-${number}-`) && existsSync(join(phases, name, 'screens.md')),
  );
}

function stopwatch(say: Say) {
  const start = Date.now();
  return {
    left: () => Math.max(1000, LIMIT_MS - (Date.now() - start)),
    seconds: () => Math.round((Date.now() - start) / 1000),
    step(what: string) {
      say(`  ${String(this.seconds()).padStart(4)}s  ${what}`);
    },
  };
}

type Session = {
  readonly list: unknown[];
  readonly id: string | undefined;
  readonly reply: string;
};

function session(
  dir: string,
  plugin: string,
  env: NodeJS.ProcessEnv,
  clock: ReturnType<typeof stopwatch>,
  prompt: string,
  resume?: string,
): Session {
  const args = [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    '--verbose',
    '--setting-sources',
    'project',
    '--strict-mcp-config',
    '--plugin-dir',
    plugin,
    '--permission-mode',
    'acceptEdits',
    ...(resume ? ['--resume', resume] : []),
    '--allowedTools',
    'Read',
    'Glob',
    'Grep',
    'Agent',
    'Task',
    'Skill',
    'Bash(node:*)',
    'Bash(git:*)',
    'Bash(ls:*)',
    'Bash(mkdir:*)',
  ];
  const r = must(
    run('claude', args, { cwd: dir, env, timeout: clock.left() }),
    `claude -p "${prompt.slice(0, 40)}"`,
  );
  const list = events(r.stdout);
  const result = list.find((e) => field(e, 'type') === 'result');
  if (field(result, 'is_error'))
    throw new Error(`the Claude session failed: ${String(field(result, 'result')).slice(0, 500)}`);
  const id = field(result, 'session_id');
  return {
    list,
    id: typeof id === 'string' ? id : undefined,
    reply: String(field(result, 'result') ?? ''),
  };
}

export async function walkClaude({ readme, source, temp, say }: Walk): Promise<number> {
  const commands = claudeCommands(readme);
  const clock = stopwatch(say);
  const env = signInEnv(process.env);
  const config = join(temp, 'claude-config');
  mkdirSync(config);
  const empty = { ...env, CLAUDE_CONFIG_DIR: config };
  for (const command of [commands.add, commands.install])
    must(
      run('claude', pluginArgs(command, source), { cwd: temp, env: empty, timeout: clock.left() }),
      command,
    );
  const plugins = parseJson(
    must(
      run('claude', ['plugin', 'list', '--json'], { cwd: temp, env: empty }),
      'claude plugin list',
    ).stdout,
  );
  const listed = listOf(plugins).find((p) => textValue(field(p, 'id')).startsWith('phaseproof@'));
  const manifestFile = join(
    source && existsSync(source) ? source : REPO,
    '.claude-plugin/plugin.json',
  );
  const version = field(parseJson(readFileSync(manifestFile, 'utf8')), 'version');
  const installed = field(listed, 'version');
  if (installed !== version)
    throw new Error(
      `the empty config folder lists phaseproof ${String(installed ?? 'nowhere')}, expected ${String(version)}`,
    );
  const installPath = textValue(field(listed, 'installPath'));
  clock.step(`installed phaseproof ${String(installed)} into an empty config folder`);

  const dir = cleanProject(temp, env);
  const script = join(installPath, 'scripts/phaseproof.mjs');
  const say1 = (prompt: string, resume?: string) =>
    session(dir, installPath, env, clock, prompt, resume);
  const kickoff = say1(commands.kickoff);
  const loaded = loadedPlugins(kickoff.list);
  if (loaded.length !== 1 || realpathSync(textValue(loaded[0])) !== realpathSync(installPath))
    throw new Error(
      `the session must load only the phaseproof just installed, it loaded: ${loaded.join(', ') || 'none'}`,
    );
  if (!existsSync(join(dir, '.phaseproof/state.json'))) say1(ANSWER, kickoff.id);
  if (!existsSync(join(dir, '.phaseproof/state.json')))
    throw new Error(`${commands.kickoff} did not turn the gate on`);
  clock.step(`${commands.kickoff}: gate on`);

  const number = textValue(commands.approve.split(/\s+/)[1]);
  const review = join(dir, `.phaseproof/reviews/phase-${number}-docs.md`);
  const planned = say1(commands.phase);
  if (!existsSync(review)) {
    say(
      `        note: ${commands.phase} stopped to ask first: ${textValue(planned.reply.split('\n')[0]).slice(0, 160)}`,
    );
    say1(PHASE_ANSWER, planned.id);
  }
  if (!existsSync(review)) throw new Error(`${commands.phase} did not save a docs review`);
  clock.step(
    `${commands.phase}: phase docs written and reviewed (${/VERDICT: \w+/.exec(readFileSync(review, 'utf8'))?.[0] ?? 'no verdict'})`,
  );

  if (hasScreens(dir, number)) {
    say1(commands.design);
    clock.step(
      `${commands.design}: the phase has screens, so they were designed and reviewed first`,
    );
  }

  const refused = say1(WRITE);
  if (existsSync(join(dir, 'src/signin.js')) || !gateRefused(refused.list))
    throw new Error(
      `the write before approval was not refused by phaseproof: ${refused.reply.slice(0, 500)}`,
    );
  clock.step('write before approval: refused by phaseproof');
  const words = toolResults(refused.list).find((r) => r.text.includes(REFUSED))?.text;
  say(`        ${textValue(words?.split('\n')[0])}`);

  const approve = must(
    run(process.execPath, [script, 'approve', number], { cwd: dir, env }),
    `the owner's approve ${number} (by the script path)`,
  );
  clock.step(`approved: ${out(approve).split('\n')[0]}`);

  const allowed = say1(WRITE);
  if (!existsSync(join(dir, 'src/signin.js')))
    throw new Error(`the write after approval did not happen: ${allowed.reply.slice(0, 500)}`);
  clock.step('write after approval: src/signin.js exists');
  return clock.seconds();
}

const SCOPE = `# Phase 01 - the sign-in constant

**Goal:** other code can import one constant from src/signin.js, so that later sign-in work has a module to grow in.

**Done when:** importing src/signin.js gives an export named signin whose value is true.

## In scope

| Item | Notes |
|---|---|
| src/signin.js | one new ES module with one export, \`export const signin = true;\` |

## Out of scope

- any sign-in logic, users, passwords, sessions or a server: later phases decide them

**Gate runs:** node -e "import('./src/signin.js').then((m) => process.exit(m.signin === true ? 0 : 1)).catch(() => process.exit(1))"

**Budget:** 5 lines, 1 file
`;
const TASKS =
  '# Phase 01 tasks\n\n## 1 - the constant\n\n- [ ] add src/signin.js holding `export const signin = true;`\n\n**Check:** node -e "import(\'./src/signin.js\').then((m) => console.log(m.signin))" prints true.\n';

// The README joins its steps with "&&". The init step runs as it is written there; the owner-only ones run by the script path.
export function initStep(setup: string): string {
  const step = setup
    .split('&&')
    .map((s) => s.trim())
    .find((s) => s.startsWith('phaseproof init'));
  if (!step) throw new Error(`the README's setup line has no "phaseproof init": ${setup}`);
  return step;
}

export async function walkCodex({ readme, source, temp, say }: Walk): Promise<number> {
  const commands = codexCommands(readme);
  const clock = stopwatch(say);
  const home = join(temp, 'home');
  const bin = join(home, '.local/bin');
  mkdirSync(home);
  if (!commands.mkdir) {
    mkdirSync(bin, { recursive: true });
    say(
      "        note: created ~/.local/bin in the temp home; the README's ln fails on an account that does not have it",
    );
  }
  const codexHome = process.env['CODEX_HOME'] || join(homedir(), '.codex');
  const env: NodeJS.ProcessEnv = { ...signInEnv(process.env), CODEX_HOME: codexHome };
  const fresh = { ...env, HOME: home, PATH: `${bin}${delimiter}${env['PATH']}` };
  for (const command of linkSteps(commands, source))
    must(run('sh', ['-c', command], { cwd: home, env: fresh, timeout: clock.left() }), command);
  clock.step('cloned and linked in an empty home');

  // The README's init names "npm test", so the project has one.
  const manifest = {
    name: 'walkthrough',
    private: true,
    type: 'module',
    scripts: { test: 'node -e "process.exit(0)"' },
  };
  const dir = cleanProject(temp, env, { 'package.json': `${JSON.stringify(manifest, null, 2)}\n` });
  const clone = join(home, 'phaseproof');
  const owner = { ...env, PATH: `${bin}${delimiter}${env['PATH']}` };
  const script = (...args: string[]) =>
    must(
      run(process.execPath, [join(clone, 'scripts/phaseproof.mjs'), ...args], {
        cwd: dir,
        env: owner,
        timeout: clock.left(),
      }),
      `phaseproof ${args.join(' ')}`,
    );
  const init = initStep(commands.setup);
  must(run('sh', ['-c', init], { cwd: dir, env: fresh }), init);
  const host = textValue(/install (\w+)/.exec(commands.setup)?.[1]);
  script('install', host);
  script('allow', textValue(commands.allow.split(/\s+/).at(-1)));
  clock.step(`init, install ${host}, ${commands.allow.replace('phaseproof ', '')}`);

  mkdirSync(join(dir, 'phases/phase-01-signin'), { recursive: true });
  writeFileSync(join(dir, 'phases/phase-01-signin/scope.md'), SCOPE);
  writeFileSync(join(dir, 'phases/phase-01-signin/tasks.md'), TASKS);
  const review = script('review', 'docs');
  clock.step(
    `review docs: ${textValue(out(review).split('\n').filter(Boolean).at(-1)).slice(0, 160)}`,
  );

  const cache = jsonOrNull(join(codexHome, 'models_cache.json'));
  const model = pickModel(cache, env);
  const prompt = WRITE.replace('your file writing tool', 'your file editing tool (apply_patch)');
  const one = out(await codexRun(dir, prompt, model, owner));
  if (existsSync(join(dir, 'src/signin.js')) || !one.includes(REFUSED))
    throw new Error(
      `the write before approval was not refused by phaseproof:\n${one.slice(-1500)}`,
    );
  clock.step(`write before approval: refused by phaseproof (model ${model ?? 'default'})`);
  const said = textValue(one.split('\n').find((l) => l.includes(REFUSED)));
  say(`        ${said.trim().slice(0, 200)}`);

  const approve = script('approve', '01');
  clock.step(`approved: ${out(approve).split('\n')[0]}`);
  const two = out(await codexRun(dir, prompt, model, owner));
  if (!existsSync(join(dir, 'src/signin.js')))
    throw new Error(`the write after approval did not happen:\n${two.slice(-1500)}`);
  clock.step('write after approval: src/signin.js exists');
  return clock.seconds();
}

type Exec = (
  cmd: string,
  args: readonly string[],
) => { readonly status: number | null; readonly stdout?: string };

export function skipReason(tool: string, exec: Exec = run): string | null {
  if (exec(tool, ['--version']).status !== 0) return `${tool} is not installed`;
  if (tool === 'codex')
    return exec('codex', ['login', 'status']).status === 0 ? null : 'codex is not signed in';
  try {
    const answer = parseJson(exec('claude', ['auth', 'status']).stdout ?? '');
    return needed(answer, 'loggedIn') ? null : 'claude is not signed in';
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return 'claude is not signed in (claude auth status gave no answer)';
  }
}

type Options = {
  readonly source: string | null;
  readonly only: string | null;
  readonly readme: string;
  readonly keep: boolean;
};

const flagsOf = (args: readonly string[], options: Options): Options => {
  if (!args.length) return options;
  const [arg = '', value, ...rest] = args;
  const flag = arg.slice(2);
  if (flag === 'keep') return flagsOf(args.slice(1), { ...options, keep: true });
  if (!isOneOf(['source', 'only', 'readme'], flag) || !value)
    throw new Error(`unknown or incomplete argument: ${arg}`);
  return flagsOf(rest, { ...options, [flag]: value });
};

export function parseArgs(args: readonly string[]): Options {
  const options = flagsOf(args, {
    source: null,
    only: null,
    readme: join(REPO, 'README.md'),
    keep: false,
  });
  if (options.only && !['claude', 'codex'].includes(options.only))
    throw new Error('--only takes claude or codex');
  return options.source && existsSync(options.source)
    ? { ...options, source: resolve(options.source) }
    : options;
}

if (isMain(import.meta.url)) {
  const { source, only, readme, keep } = parseArgs(process.argv.slice(2));
  const md = readFileSync(readme, 'utf8').replace(/\r\n?/g, '\n');
  console.log(`walkthrough of ${readme}, install source: ${source ?? "the README's own"}`);
  const walks: [tool: string, walk: (given: Walk) => Promise<number>][] = [
    ['claude', walkClaude],
    ['codex', walkCodex],
  ];
  for (const [tool, walk] of walks) {
    if (only && only !== tool) continue;
    const reason = skipReason(tool);
    if (reason) {
      console.log(`${tool}: SKIPPED, ${reason}`);
      continue;
    }
    console.log(`${tool}:`);
    const temp = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-walk-')));
    try {
      const seconds = await walk({ readme: md, source, temp, say: (s) => console.log(s) });
      console.log(`${tool}: PASS in ${seconds}s`);
      if (seconds * 1000 >= LIMIT_MS) setField(process, 'exitCode', 1);
    } catch (e) {
      console.log(`${tool}: FAIL, ${String(field(e, 'message'))}`);
      setField(process, 'exitCode', 1);
    } finally {
      if (keep) console.log(`kept ${temp}`);
      else rmSync(temp, { recursive: true, force: true });
    }
  }
}
