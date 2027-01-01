// The write gate: whether a file tool may change one file.
import { lstatSync } from 'node:fs';
import { readOrDefault, samePath } from '../../kernel';
import { linkedPath, toProjectPath, writeTarget } from '../../kernel/io';
import { DEFAULT_CONFIG, inStateDir, isDoc } from '../../phase';
import {
  configChanged,
  currentPhase,
  firstClosed,
  hookConfigFiles,
  loadConfig,
  simZone,
} from '../../phase/io';
import { ALLOW, refuse, type Verdict } from '../refusal';
import { closedState } from './closed';
import { lockOn } from './locked';
import { touchesVerdict } from './touches';

const OUTSIDE_REVIEW = /^phase-\d+-[a-z]+\.[^.]*\./i;
const WRITABLE_STATE = [/^\.phaseproof\/reviews\/[a-z0-9._-]+$/, /^\.phaseproof\/config\.json$/];

// `name` is the path as the tool gave it, `path` the one the write would really reach.
type Write = {
  readonly root: string;
  readonly host: string;
  readonly name: string | null;
  readonly path: string | null;
  readonly isHardLinked: boolean;
};

type Inside = Write & { readonly path: string };

const isHardLinked = (file: string): boolean =>
  readOrDefault(() => {
    const stats = lstatSync(file);
    return stats.isFile() && stats.nlink > 1;
  }, false);

const describeWrite = (root: string, host: string, file: unknown): Write => {
  const given = String(file);
  const name = toProjectPath(root, given);
  const target = writeTarget(root, given);
  const path = toProjectPath(root, target);
  return { root, host, name, path, isHardLinked: isHardLinked(target) };
};

const isWritableState = (path: string): boolean =>
  WRITABLE_STATE.some((pattern) => pattern.test(path)) &&
  !OUTSIDE_REVIEW.test(path.split('/').pop() ?? '');

// The few state files an agent writes by hand, and only under their own names.
const isHandWritten = ({ root, host, name, path, isHardLinked: isLinked }: Write): boolean => {
  if (path === null || name !== path || isLinked || !isWritableState(path)) return false;
  const isClosedReview = host !== 'claude' && /^\.phaseproof\/reviews\//.test(path);
  return !isClosedReview && !firstClosed(root, path);
};

const stateVerdict = (write: Write): Verdict =>
  isHandWritten(write)
    ? ALLOW
    : refuse({ kind: 'record-file', facts: { path: `${write.path ?? write.name}` } });

// The documents as they were signed: a list changed since then opens nothing.
const docPathsNow = (root: string, phase: string | null): readonly unknown[] =>
  phase && configChanged(root, phase) ? DEFAULT_CONFIG.docPaths : loadConfig(root).docPaths;

const whileClosed = (root: string): Verdict => {
  const closed = closedState(root);
  return closed ? refuse(closed) : ALLOW;
};

const openCodeVerdict = (write: Inside): Verdict => {
  const closed = whileClosed(write.root);
  return closed.allow ? touchesVerdict(write.root, write) : closed;
};

const codeVerdict = (write: Inside): Verdict => {
  const { root, name, path, isHardLinked: isLinked } = write;
  const phase = currentPhase(root);
  const zone = simZone(root, path, phase);
  if (zone === 'signed') {
    return refuse({ kind: 'signed-file', facts: { path, phase: `${phase}` } });
  }
  if (zone === 'open' && name === path && !isLinked && !linkedPath(root, path)) return ALLOW;
  if (isDoc(path, docPathsNow(root, phase)) && !isLinked) return ALLOW;
  return openCodeVerdict(write);
};

const projectVerdict = (write: Inside): Verdict => {
  const { root, path } = write;
  if (hookConfigFiles(root).some((file) => samePath(file, path))) {
    return refuse({ kind: 'hook-config', facts: { path } });
  }
  const lock = lockOn(root, path);
  if (lock.state === 'locked') {
    return refuse({ kind: 'locked-test', facts: { path, phase: lock.phase } });
  }
  if (lock.state === 'writable' && !write.isHardLinked) return ALLOW;
  return codeVerdict(write);
};

export const judgeFile = (root: string, host: string, file: unknown): Verdict => {
  const write = describeWrite(root, host, file);
  const { name, path } = write;
  if ((path && inStateDir(path)) || (name && inStateDir(name))) return stateVerdict(write);
  return path ? projectVerdict({ ...write, path }) : ALLOW;
};
