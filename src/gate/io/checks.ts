import { spawnSync } from 'node:child_process';
import { pluginFile } from '../../phase/io';
import { CHECK_TIMEOUT_MS, outputTail, type CheckResult } from '../checks';

// run-check stops the command itself. This is for the case that it cannot.
const GRACE_MS = 30_000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

const runCheck = (root: string, cmd: string, timeoutMs: number): CheckResult => {
  const started = Date.now();
  const runner = pluginFile('scripts', 'lib', 'run-check.mjs');
  const result = spawnSync(process.execPath, [runner, cmd, String(timeoutMs)], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: MAX_OUTPUT_BYTES,
    timeout: timeoutMs + GRACE_MS,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  return {
    cmd,
    code: typeof result.status === 'number' ? result.status : 1,
    ms: Date.now() - started,
    tail: outputTail(output, result.error?.message),
  };
};

export const runChecks = (
  root: string,
  commands: readonly string[],
  timeoutMs: number = CHECK_TIMEOUT_MS,
): CheckResult[] => commands.map((cmd) => runCheck(root, cmd, timeoutMs));
