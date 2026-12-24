// Asks a reviewer that is a program on this computer.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Provider } from '../../phase';
import { duration } from '../outside';
import { run, type Run } from './process';

export type CommandProvider = Extract<Provider, { readonly kind: 'command' }>;

export type Program = {
  readonly name: string;
  readonly provider: CommandProvider;
  // Where the program was found when the owner allowed it.
  readonly path: string;
};

export type Question = {
  readonly model: string;
  readonly brief: string;
  readonly env: NodeJS.ProcessEnv;
};

export type Reply = { readonly reply: string; readonly changed: boolean };

const status = (root: string): string | null => {
  const result = spawnSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 256 * 1024 * 1024,
  });
  return result.status === 0 ? result.stdout : null;
};

const failure = ({ name, provider }: Program, { isLate, code, stderr }: Run): string | null => {
  if (isLate)
    return `${name} did not finish within ${duration(provider.timeoutMs)} and was stopped`;
  if (code === 0) return null;
  const last = stderr.trim().split('\n').slice(-3).join(' | ').slice(0, 300);
  return `${name} exited with code ${code}: ${last}`;
};

type Folder = { readonly root: string; readonly out: string };

const answer = async (program: Program, question: Question, { root, out }: Folder) => {
  const { provider, path, name } = program;
  const { model, brief, env } = question;
  // The order matters: a brief that names a placeholder is left as it is.
  const args = provider.command
    .slice(1)
    .map((arg) =>
      arg.replaceAll('{model}', model).replaceAll('{out}', out).replaceAll('{prompt}', brief),
    );
  const input = provider.input === 'arg' ? '' : brief;
  const { timeoutMs } = provider;
  const finished = await run({ path, args, cwd: root, env, input, timeoutMs });
  const failed = failure(program, finished);
  if (failed) throw new Error(failed);
  const reply = existsSync(out) ? readFileSync(out, 'utf8') : finished.stdout;
  if (!reply.trim()) throw new Error(`${name} finished without any text`);
  return reply;
};

export const askCommand = async (
  root: string,
  program: Program,
  question: Question,
): Promise<Reply> => {
  const { name, path } = program;
  if (!existsSync(path)) {
    throw new Error(
      `${path}, where ${name} was allowed, is gone. The owner runs phaseproof allow ${name} again`,
    );
  }
  const folder = mkdtempSync(join(tmpdir(), 'phaseproof-out-'));
  const before = status(root);
  try {
    const reply = await answer(program, question, { root, out: join(folder, 'reply.md') });
    const after = status(root);
    return { reply, changed: before !== null && after !== null && before !== after };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};
