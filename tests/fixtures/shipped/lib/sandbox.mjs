// One throwaway folder per case: the project, a home, a temp folder, and a PATH that holds only git, Node and the case's fakes.
import { chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const WINDOWS = process.platform === 'win32';
export const FIXTURES = fileURLToPath(new URL('../', import.meta.url));
const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const SHIPPED = ['bin', 'scripts', 'hooks', 'agents', 'templates', '.claude-plugin', 'package.json'];
const FIXED_DATE = '2026-01-10T10:00:00Z';
const TIMEOUT_MS = 60000;
// Windows keeps a folder busy for a moment after a process in it was stopped.
const REMOVE = { recursive: true, force: true, maxRetries: 10, retryDelay: 100 };

const findOnPath = (name) =>
  (process.env.PATH ?? '')
    .split(delimiter)
    .filter(Boolean)
    .map((dir) => join(dir, name))
    .find((file) => {
      try {
        return statSync(file).isFile();
      } catch {
        return false;
      }
    });

// A hard link would be cheaper on Windows, but it is the program running this test, and Windows does not delete that.
function linkProgram(from, to) {
  if (WINDOWS) copyFileSync(from, to);
  else symlinkSync(from, to);
}

// Shared by every case and read only. The plugin is a copy of what ships, so no path of this checkout can reach a recording,
// with stand-in skills so that a change of skill wording does not change what `install codex` writes.
export function makeShared() {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'phaseproof-shipped-')));
  const plugin = join(base, 'plugin');
  for (const entry of SHIPPED) cpSync(join(REPO, entry), join(plugin, entry), { recursive: true });
  // Stand-ins for the skills and the reviewer instructions too: the brief a reviewer is sent holds them.
  for (const stand of ['skills', 'agents']) cpSync(join(FIXTURES, stand), join(plugin, stand), { recursive: true });
  const bin = join(base, 'bin');
  mkdirSync(bin);
  const git = findOnPath(WINDOWS ? 'git.exe' : 'git');
  if (!git) throw new Error('git was not found on PATH');
  linkProgram(process.execPath, join(bin, WINDOWS ? 'node.exe' : 'node'));
  // git.exe finds its own files from where it sits, so on Windows its folder goes on PATH instead of a link.
  if (!WINDOWS) linkProgram(git, join(bin, 'git'));
  return { base, plugin, bin, gitDir: WINDOWS ? dirname(git) : null, remove: () => rmSync(base, REMOVE) };
}

const SYSTEM_KEYS = ['SystemRoot', 'SystemDrive', 'ComSpec', 'PATHEXT', 'windir'];

function environment(box, extra) {
  const system = WINDOWS ? Object.fromEntries(SYSTEM_KEYS.filter((k) => process.env[k]).map((k) => [k, process.env[k]])) : {};
  // phaseproof stops a timed out check with taskkill, which Node finds only through PATH.
  const tools = WINDOWS ? join(process.env.SystemRoot, 'System32') : null;
  const path = [box.fakes, box.shared.bin, box.shared.gitDir, tools].filter(Boolean).join(delimiter);
  return {
    ...system,
    PATH: path,
    HOME: box.home,
    USERPROFILE: box.home,
    TMPDIR: box.temp,
    TEMP: box.temp,
    TMP: box.temp,
    LANG: 'C',
    LC_ALL: 'C',
    TZ: 'UTC',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: join(box.home, '.gitconfig'),
    GIT_AUTHOR_NAME: 'Owner',
    GIT_AUTHOR_EMAIL: 'owner@example.com',
    GIT_AUTHOR_DATE: FIXED_DATE,
    GIT_COMMITTER_NAME: 'Owner',
    GIT_COMMITTER_EMAIL: 'owner@example.com',
    GIT_COMMITTER_DATE: FIXED_DATE,
    // Where the fake programs note what they were given.
    FAKE_CALLS: join(box.calls, 'log.jsonl'),
    ...box.env,
    ...extra,
  };
}

export function makeBox(shared) {
  const root = realpathSync.native(mkdtempSync(join(shared.base, 'case-')));
  const dirs = Object.fromEntries(['project', 'home', 'temp', 'fakes', 'state', 'calls'].map((name) => [name, join(root, name)]));
  for (const dir of Object.values(dirs)) mkdirSync(dir);
  const box = { shared, root, ...dirs, env: {}, closers: [], ports: [] };

  box.path = (rel) => join(box.project, ...rel.split('/'));
  box.put = (rel, content) => {
    mkdirSync(dirname(box.path(rel)), { recursive: true });
    writeFileSync(box.path(rel), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
  };
  box.read = (rel) => readFileSync(box.path(rel), 'utf8');
  box.backdate = (rel) => utimesSync(box.path(rel), new Date(FIXED_DATE), new Date(FIXED_DATE));
  box.sha256 = (text) => createHash('sha256').update(text).digest('hex');
  box.latest = (dir, name) => {
    const found = readdirSync(box.path(dir)).filter((n) => name.test(n)).sort((a, b) => statSync(box.path(`${dir}/${a}`)).mtimeMs - statSync(box.path(`${dir}/${b}`)).mtimeMs);
    return `${dir}/${found.at(-1)}`;
  };
  box.fake = (name, source) => {
    const file = join(box.fakes, name);
    writeFileSync(file, readFileSync(join(FIXTURES, 'fakes', source)));
    chmodSync(file, 0o755);
  };
  box.git = (...args) => {
    const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: box.project, env: environment(box), encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr || r.error?.message}`);
    return r.stdout.trim();
  };
  box.initGit = () => {
    box.git('init', '-q', '-b', 'main', '--object-format=sha1');
    box.git('config', 'core.autocrlf', 'false');
  };
  box.commit = (message) => {
    box.git('add', '-A');
    box.git('commit', '-q', '-m', message);
  };
  box.run = (script, { args = [], stdin = '', env = {}, cwd = '.' } = {}) =>
    new Promise((done, fail) => {
      const child = spawn(process.execPath, [join(shared.plugin, ...script.split('/')), ...args], {
        cwd: join(box.project, cwd),
        env: environment(box, env),
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const out = { stdout: [], stderr: [] };
      const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);
      for (const stream of ['stdout', 'stderr']) child[stream].on('data', (chunk) => out[stream].push(chunk));
      child.stdin.on('error', () => {});
      child.stdin.end(stdin);
      child.on('error', fail);
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        done({ code: code ?? signal, stdout: Buffer.concat(out.stdout).toString('utf8'), stderr: Buffer.concat(out.stderr).toString('utf8') });
      });
    });
  box.must = async (script, options) => {
    const r = await box.run(script, options);
    if (r.code !== 0) throw new Error(`setup step ${script} ${(options?.args ?? []).join(' ')} exited ${r.code}: ${r.stdout}${r.stderr}`);
    return r;
  };
  box.close = () => {
    for (const close of box.closers) close();
    rmSync(root, REMOVE);
  };
  return box;
}

export const listFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)]));
