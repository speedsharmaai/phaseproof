// The one stopper of the tests, and the calls they make on it.
import { createStopper } from '../../../../src/sim/io/index.ts';

let held = null;

// A new one only after a cleanup has ended with the process still here, which a test alone can do.
export function stopper() {
  if (!held || held.isSpent()) held = createStopper((code) => process.exit(code));
  return held;
}

export const abortSignal = () => stopper().signal();
export const on = (phase, fn) => stopper().on(phase, fn);
