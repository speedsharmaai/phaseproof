import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { benchOf } from './bench';

// Of a test, the helpers use only its clean-up.
type Cleanup = Pick<TestContext, 'after'>;

type Bench = ReturnType<typeof benchOf>;

type Reply = Readonly<{ status: number; headers?: Record<string, string>; body: unknown }>;

type Request = Readonly<{ url: string | undefined; headers: IncomingHttpHeaders; body: string }>;

export type ReplyServer = Readonly<{
  requests: Request[];
  replies: Reply[];
  reply: (text: string) => Reply;
  url: string;
  port: number;
  server: Server;
}>;

export function tempProject(t: Cleanup): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

export function put(root: string, rel: string, text: string | Buffer = ''): string {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
}

export const cli = (root: string, ...argv: string[]): ReturnType<Bench['cli']> =>
  benchOf().cli(root, ...argv);

export const PASS = 'VERDICT: PASS\n\n## Findings\n- [minor] README.md:3 typo\n';
export const FAIL = 'VERDICT: FAIL\n\n## Findings\n- [blocker] src/a.js:10 no test\n';

export function approvedProject(t: Cleanup, checks = ['node -e "process.exit(0)"']): string {
  const root = tempProject(t);
  cli(root, 'init', ...checks.flatMap((c) => ['--check', c]));
  put(root, 'phases/phase-01-auth/scope.md', '# Phase 01\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  const r = cli(root, 'approve', '01');
  if (r.code !== 0) throw new Error(r.err);
  return root;
}

export const cliAsync = (root: string, ...argv: string[]): ReturnType<Bench['cliAsync']> =>
  benchOf().cliAsync(root, ...argv);

export function git(root: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

export const commitAll = (root: string): void => {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'work');
};

export function gitProject(t: Cleanup, config: object = {}): string {
  const root = tempProject(t);
  git(root, 'init', '-q');
  for (const [k, v] of [
    ['user.email', 't@example.com'],
    ['user.name', 't'],
    ['commit.gpgsign', 'false'],
  ] as const)
    git(root, 'config', k, v);
  cli(root, 'init', '--check', 'node -e "process.exit(0)"');
  const file = join(root, '.phaseproof/config.json');
  const written: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof written !== 'object') throw new Error(`${file} does not hold an object`);
  writeFileSync(file, `${JSON.stringify({ ...written, ...config }, null, 2)}\n`);
  put(
    root,
    'phases/phase-01-auth/scope.md',
    '# Phase 01\n\n**Goal:** log in\n\n**Done when:** a user can log in\n',
  );
  put(root, 'phases/phase-01-auth/tasks.md', '# tasks\n\n- [ ] login\n');
  put(root, '.phaseproof/reviews/phase-01-docs.md', PASS);
  commitAll(root);
  return root;
}

export function replyServer(t: Cleanup, port = 0): Promise<ReplyServer> {
  const requests: Request[] = [];
  const replies: Reply[] = [];
  const reply = (text: string): Reply => ({
    status: 200,
    body: { choices: [{ message: { content: text } }] },
  });
  const server = createServer((req, res) => {
    const parts: string[] = [];
    req.on('data', (d) => parts.push(String(d)));
    req.on('end', () => {
      requests.push({ url: req.url, headers: req.headers, body: parts.join('') });
      const next = replies.shift() ?? reply(PASS);
      res.writeHead(next.status, { 'content-type': 'application/json', ...next.headers });
      res.end(typeof next.body === 'string' ? next.body : JSON.stringify(next.body));
    });
  });
  return new Promise((done) => {
    server.listen(port, '127.0.0.1', () => {
      t.after(() => void server.close());
      const address = server.address();
      if (address === null || typeof address === 'string') throw new Error('no port to listen on');
      const url = `http://127.0.0.1:${address.port}/v1`;
      done({ requests, replies, reply, url, port: address.port, server });
    });
  });
}

type FakeTool = Readonly<{
  dir: string;
  replyFile: string;
  command: string[];
  say: (text: string) => void;
  brief: () => string;
}>;

const FAKE_TOOL = `const fs = require('node:fs');
const cp = require('node:child_process');
const [replyFile, out] = process.argv.slice(2);
fs.writeFileSync(replyFile + '.brief', fs.readFileSync(0, 'utf8'));
const reply = fs.readFileSync(replyFile, 'utf8');
if (reply === 'HANG') {
  fs.writeFileSync(replyFile + '.pid', String(cp.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }).pid));
  setInterval(() => {}, 1000);
} else {
  if (reply.startsWith('TOUCH')) fs.writeFileSync('touched.txt', 'x');
  fs.writeFileSync(out, reply);
}
`;

export function fakeTool(t: Cleanup, reply = PASS): FakeTool {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-tool-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = join(dir, 'tool.cjs');
  const replyFile = join(dir, 'reply.txt');
  writeFileSync(script, FAKE_TOOL);
  writeFileSync(replyFile, reply);
  return {
    dir,
    replyFile,
    command: [process.execPath, script, replyFile, '{out}'],
    say: (text: string) => writeFileSync(replyFile, text),
    brief: () => readFileSync(`${replyFile}.brief`, 'utf8'),
  };
}

export const readAll = (dir: string): string =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => readFileSync(join(e.parentPath ?? e.path, e.name), 'utf8'))
    .join('\n');

export const docPages = (): string[] =>
  ['docs/guide', 'docs/reference'].flatMap((dir) =>
    readdirSync(new URL(`../${dir}/`, import.meta.url))
      .filter((f) => f.endsWith('.md'))
      .map((f) => `${dir}/${f}`),
  );

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'ESRCH');
  }
};

// A stopped program can still be listed for a moment, until the system clears it away.
export async function isGone(pid: number, withinMs = 5000): Promise<boolean> {
  const deadline = Date.now() + withinMs;
  while (isAlive(pid) && Date.now() < deadline) await sleep(20);
  return !isAlive(pid);
}

// What a JSON text holds, once `isKind` has looked at it.
export const parsed = <T>(text: string, isKind: (value: unknown) => value is T): T => {
  const value: unknown = JSON.parse(text);
  if (!isKind(value)) throw new Error(`not what the test expects: ${text.slice(0, 200)}`);
  return value;
};

export const isList = (value: unknown): value is unknown[] => Array.isArray(value);

// The whole numbers from `from` up to and not including `end`.
export const range = (end: number, from = 0): number[] =>
  Array.from({ length: Math.max(0, end - from) }, (_, index) => from + index);

// Waits for something another process or a server does, and fails at the limit.
export const waitFor = async (
  isDone: () => boolean,
  withinMs: number,
  what: string,
): Promise<void> => {
  const deadline = Date.now() + withinMs;
  while (!isDone()) {
    if (Date.now() > deadline) throw new Error(`${what} did not happen in ${withinMs} ms`);
    await sleep(20);
  }
};

// The case that took longest, of the names and times gathered so far.
export const slowest = (times: readonly (readonly [string, number])[]): readonly [string, number] =>
  times.reduce((most, each) => (each[1] > most[1] ? each : most));
