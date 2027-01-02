// One command in the copy, through run-check, which stops the whole tree of processes. It waits
// without blocking, so that a signal is handled.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { delimiter, join, relative, isAbsolute } from 'node:path';
import { gitEnv } from '../../affected/io';
import { pluginFile } from '../../phase/io';
import type { Run } from '../output';

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
// What a command leaves behind can hold its output open. It gets this long after the end.
const DRAIN_MS = 1000;
const LATE = 124;

export class Stopped extends Error {}

export type Places = {
  readonly top: string;
  // The copy of the top, and the temporary folder of the commands.
  readonly folder: string;
  readonly temp: string;
};

// The PATH of `npx` and the like holds `node_modules/.bin` of the project, whose copy is meant.
const pathInCopy = (value: string, { top, folder }: Places): string =>
  value
    .split(delimiter)
    .map((entry) => {
      const below = relative(top, entry);
      const isOutside = !isAbsolute(entry) || below.startsWith('..') || isAbsolute(below);
      return isOutside ? entry : join(folder, below);
    })
    .join(delimiter);

export const commandEnv = (places: Places): NodeJS.ProcessEnv =>
  Object.fromEntries([
    ...Object.entries(gitEnv())
      // Inside `node --test` a second one would skip everything and pass.
      .filter(([name]) => name !== 'NODE_TEST_CONTEXT')
      .map(([name, value]) => [
        name,
        /^path$/i.test(name) ? pathInCopy(value ?? '', places) : value,
      ]),
    ['CI', '1'],
    ['TMPDIR', places.temp],
    ['TMP', places.temp],
    ['TEMP', places.temp],
  ]);

// The end of the output, where the failures are, when it is more than can be kept.
const collector = (): { readonly add: (chunk: Buffer) => void; readonly text: () => string } => {
  const chunks: Buffer[] = [];
  const size: number[] = [0];
  const add = (chunk: Buffer): void => {
    chunks.push(chunk);
    size.push((size.pop() ?? 0) + chunk.length);
    while ((size[0] ?? 0) > MAX_OUTPUT_BYTES && chunks.length > 1) {
      size.push((size.pop() ?? 0) - (chunks.shift()?.length ?? 0));
    }
  };
  return { add, text: () => Buffer.concat(chunks).toString('utf8') };
};

// run-check stops everything it started when it is told to end. Windows has no way to tell it.
const stop = (child: ChildProcess): void => {
  if (process.platform !== 'win32') child.kill('SIGTERM');
  else if (child.pid !== undefined) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  }
};

type Command = {
  readonly command: string;
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly limitMs: number;
  readonly signal: AbortSignal;
};

// Rejects with `Stopped` once the signal is given and the command is gone.
export const runCommand = ({ command, cwd, env, limitMs, signal }: Command): Promise<Run> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Stopped());
    const runner = pluginFile('scripts', 'lib', 'run-check.mjs');
    const limit = String(Math.ceil(limitMs));
    // A server that a failed test left behind would hold its port in the next run.
    const child = spawn(process.execPath, [runner, command, limit, 'stop-left'], {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const output = collector();
    child.stdout.on('data', output.add);
    child.stderr.on('data', output.add);
    const abort = (): void => stop(child);
    signal.addEventListener('abort', abort, { once: true });
    const settle = (code: number): void => {
      signal.removeEventListener('abort', abort);
      if (signal.aborted) return reject(new Stopped());
      const text = output.text();
      const isLate = code === LATE && text.includes('phaseproof: timed out after');
      resolve({ code, isLate, output: text });
    };
    child.on('error', reject);
    child.on('exit', (code) => {
      const drained = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
      }, DRAIN_MS);
      child.on('close', () => {
        clearTimeout(drained);
        // Ctrl-C reaches the runner too, which can end before this process has seen its own.
        setImmediate(settle, code ?? 1);
      });
    });
  });
