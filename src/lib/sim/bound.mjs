// The one docker client and the one stopper of the files here that are not converted yet. It goes
// with the last of them, and the test doorway and the commands hold these themselves.
import { createDocker, createStopper } from '../../sim/io/index.ts';

let fake = null;
let pinned = null;
let held = null;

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

// A new one only after a cleanup has ended with the process still here, which a test alone can do.
export function stopper() {
  if (!held || held.isSpent()) held = createStopper((code) => process.exit(code));
  return held;
}

export const client = (root, signed = null) => createDocker({ root, stopper: stopper(), fake, pinned: signed ?? pinned });
