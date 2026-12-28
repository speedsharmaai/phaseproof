// The hook when the agent wants to stop: checks that are red on unchanged code are said once.
import { existsSync } from 'node:fs';
import { attempt, field, needed, parseJson, readOrDefault } from '../../kernel';
import { readJson, writeJson } from '../../kernel/io';
import { approvalFile, blockFile, gateFile, ppPath, runFile } from '../../phase';
import { findRoot, isActive, loadState } from '../../phase/io';
import { closedReason } from '../../hosts/io';
import { driftSince, isFingerprint } from '../../gate';
import { codeFingerprint } from '../../gate/io';

const nudgeFile = (root: string, phase: string): string =>
  ppPath(root, 'runs', `phase-${phase}-stop.json`);

// The phase that is being built right now, or null.
const building = (root: string): string | null => {
  if (!isActive(root)) return null;
  const phase = field(loadState(root), 'phase');
  if (typeof phase !== 'string' || !/^\d{1,3}$/.test(phase)) return null;
  if (!existsSync(approvalFile(root, phase))) return null;
  if (existsSync(blockFile(root, phase)) || existsSync(gateFile(root, phase))) return null;
  return closedReason(root) ? null : phase;
};

const failedCommands = (run: unknown): string[] => {
  const results = field(run, 'results');
  if (!Array.isArray(results)) return [];
  return results
    .filter((result: unknown) => field(result, 'code') !== 0)
    .map((result: unknown) => String(field(result, 'cmd')));
};

const isUnchanged = (root: string, run: unknown): boolean => {
  const fingerprint = field(run, 'fingerprint');
  if (!isFingerprint(fingerprint)) return false;
  const now = codeFingerprint(root, field(run, 'base'));
  if (!now) return false;
  const { changed, fresh } = driftSince(fingerprint, now);
  return !changed.length && !fresh.length;
};

// Once for each run, and only when it can be remembered.
const isFirstTime = (root: string, phase: string, ranAt: unknown): boolean => {
  if (field(readJson(nudgeFile(root, phase), null), 'ranAt') === ranAt) return false;
  const record = { phase, ranAt, nudgedAt: new Date().toISOString() };
  return attempt(() => writeJson(nudgeFile(root, phase), record)).ok;
};

export const nudge = (root: string, input: unknown): string | null => {
  if (needed(input, 'stop_hook_active') === true) return null;
  const tasks = field(input, 'background_tasks');
  if (Array.isArray(tasks) && tasks.length) return null;
  const phase = building(root);
  if (phase === null) return null;
  const run = readJson(runFile(root, phase), null);
  const failing = failedCommands(run);
  if (!failing.length || !isUnchanged(root, run)) return null;
  if (!isFirstTime(root, phase, field(run, 'ranAt'))) return null;
  return `phaseproof: the last check run for phase ${phase} failed (${failing.slice(0, 3).join(', ')}) and no code has changed since. Fix it before you finish, or tell the owner plainly that the checks are red and why you are stopping.`;
};

const answer = (raw: string, projectDir: string | undefined): string => {
  const input = parseJson(raw);
  const from = projectDir || needed(input, 'cwd');
  if (typeof from !== 'string') return '';
  const reason = nudge(findRoot(from), input);
  return reason ? JSON.stringify({ decision: 'block', reason }) : '';
};

export const respond = (raw: string, projectDir = process.env['CLAUDE_PROJECT_DIR']): string =>
  readOrDefault(() => answer(raw, projectDir), '');
