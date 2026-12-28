// The one docker client of the tests, and the calls they make on it.
import { createDocker, runProgram as run } from '../../../../src/sim/io/index.ts';
import { stopper } from './signals.mjs';

let fake = null;
let pinned = null;

export function useDocker(fn) {
  const before = fake;
  const timed = ({ timeoutMs, maxBytes, ...rest }) => ({ ...rest, ...(timeoutMs === undefined ? {} : { timeout: timeoutMs }), ...(maxBytes === undefined ? {} : { maxBytes }) });
  fake = fn && { sync: (args) => fn(args), run: (args, options) => fn(args, timed(options)) };
  return () => {
    fake = before;
  };
}

export function usePinnedProgram(path) {
  pinned = path;
  return () => {
    pinned = null;
  };
}

export const client = (root, signed = null) => createDocker({ root, stopper: stopper(), fake, pinned: signed ?? pinned });

export { DockerError, tail } from '../../../../src/sim/index.ts';
export { KILL_AFTER_MS, SETTLE_AFTER_EXIT_MS } from '../../../../src/sim/io/index.ts';

const inMs = ({ timeout, ...rest } = {}) => ({ ...rest, ...(timeout === undefined ? {} : { timeoutMs: timeout }) });

export const dockerProgram = (root) => client(root).program();
export const dockerSync = (root, args, { timeout } = {}) => client(root).sync(args, timeout);
export const dockerRun = (root, args, options) => client(root).run(args, inMs(options));
export const runProgram = (path, args, options = {}) => run(path, args, { signal: stopper().signal(), ...inMs(options) });
