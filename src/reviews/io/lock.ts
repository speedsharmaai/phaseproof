// One review or `allow` at a time, so that two cannot write the record of rounds at once.
import { closeSync, mkdirSync, openSync, rmSync, unlinkSync, writeSync } from 'node:fs';
import { attempt, isRecord } from '../../kernel';
import { readText } from '../../kernel/io';
import { ppPath } from '../../phase';
import { lockFile } from '../../phase/io';

const codeOf = (error: unknown): unknown => (isRecord(error) ? error['code'] : undefined);

const take = (file: string): void => {
  const descriptor = openSync(file, 'wx');
  writeSync(descriptor, String(process.pid));
  closeSync(descriptor);
};

const isRunning = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  const signalled = attempt(() => process.kill(pid, 0));
  return signalled.ok || codeOf(signalled.error) === 'EPERM';
};

// Answers the function that gives the lock back.
export const takeLock = (root: string): (() => void) => {
  const file = lockFile(root);
  mkdirSync(ppPath(root, 'runs'), { recursive: true });
  const first = attempt(() => take(file));
  if (!first.ok) {
    if (codeOf(first.error) !== 'EEXIST') throw first.error;
    const pid = Number(readText(file));
    if (isRunning(pid)) {
      throw new Error(
        `another phaseproof review or allow is already running (process ${pid}). Wait for it`,
      );
    }
    unlinkSync(file);
    take(file);
  }
  // A read-only folder must not hide the review's own result: the lock is stale once this ends.
  return () => {
    attempt(() => rmSync(file, { force: true }));
  };
};
