// One tool call against the project's gate.
import { isActive } from '../../phase/io';
import { judgeCommand } from '../command';
import { ALLOW, refuse, type Verdict } from '../refusal';
import { judgeFile } from './write';

export type Call = {
  readonly root: string | null;
  readonly host?: string | undefined;
  // A command is judged instead of the files when it is given.
  readonly command?: unknown;
  readonly write?: readonly unknown[] | undefined;
  // The tool writes, and no path could be read from what it was given.
  readonly unreadable?: boolean | undefined;
  readonly tool?: unknown;
};

const judgeFiles = (root: string, host: string, files: readonly unknown[]): Verdict => {
  for (const file of files) {
    const verdict = judgeFile(root, host, file);
    if (!verdict.allow) return verdict;
  }
  return ALLOW;
};

const judgeActive = (root: string, call: Call): Verdict => {
  const { host = 'claude', command, write = [], unreadable = false, tool = 'file tool' } = call;
  if (command !== undefined) return judgeCommand(host, command);
  if (unreadable) return refuse({ kind: 'unreadable', facts: { tool } });
  return judgeFiles(root, host, write);
};

export const judgeCall = (call: Call): Verdict =>
  call.root && isActive(call.root) ? judgeActive(call.root, call) : ALLOW;
