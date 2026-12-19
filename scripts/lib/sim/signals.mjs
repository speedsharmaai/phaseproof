// The one place that reacts to SIGINT, SIGTERM and SIGHUP (closing the terminal) while a simulation is being built or run.
// Every layer registers its cleanup here, by phase; none installs a listener of its own. On the first signal this module owns the cleanup,
// in a fixed order, keys first; the main path stops where it is (see settle) and never cleans up, rewrites a record or prints after a signal.
export const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
export const EXIT = { SIGINT: 130, SIGHUP: 129, SIGTERM: 143 };
export const ORDER = ['keys', 'abort', 'faults', 'stamp', 'teardown', 'worktree'];
export const SETTLE_MS = 5000;
export const SWEEP_MS = 1500;

const steps = Object.fromEntries(ORDER.map((p) => [p, new Set()]));
const inflight = new Set();
let hit = null;
let controller = new AbortController();
let listening = false;
let open;
let gate = new Promise((r) => (open = r));

export const interrupted = () => hit !== null;

// Long-running docker calls, so the abort phase can wait for them to finish before containers are removed by label.
export function track(promise) {
  inflight.add(promise);
  const done = () => inflight.delete(promise);
  promise.then(done, done);
  return promise;
}

// Aborted on the first signal: a fetch or a docker call started with it is stopped, and tracked, so the cleanup waits for it.
export const abortSignal = () => controller.signal;

// One turn of the event loop, so a signal that arrived while the main path ran without yielding is handled (and the process exits under us)
// before the main path goes on or finishes.
export const checkpoint = () => settle(new Promise((r) => setImmediate(r)));

// After a signal the main path waits here, and the process exits under it.
export async function settle(value) {
  const v = await value;
  if (hit) await gate;
  return v;
}

async function handler(sig) {
  if (hit) return;
  hit = sig;
  controller.abort();
  let left = 0;
  for (const phase of ORDER) {
    for (const fn of [...steps[phase]]) {
      try {
        await fn(sig);
      } catch {
        // the next step still runs; the exit code says the run was cut off
      }
    }
    if (phase === 'abort') await Promise.race([Promise.allSettled([...inflight]), new Promise((r) => setTimeout(r, SETTLE_MS))]);
    if (phase === 'teardown') {
      // The daemon can still finish a create request after the program that sent it is gone: look again, and say what is left.
      await new Promise((r) => setTimeout(r, SWEEP_MS));
      for (const fn of [...steps.teardown]) {
        try {
          left += Number(await fn(sig)) || 0;
        } catch {
          left += 1;
        }
      }
    }
  }
  if (sig !== 'SIGHUP') {
    try {
      process.stderr.write(left ? `interrupted: ${left} container${left === 1 ? '' : 's'} of the simulation could not be removed. Run phaseproof sim down\n` : 'interrupted: what was started has been removed\n');
    } catch {
      // a message that cannot be written does not matter
    }
  }
  process.exit(EXIT[sig] ?? 143);
  // Only reached when exit is replaced, as in a test: the main path goes on, and the next run starts clean.
  hit = null;
  controller = new AbortController();
  open();
  gate = new Promise((r) => (open = r));
}

// Registers one cleanup step under a phase and returns the function that takes it back. The listeners are installed with the first step and
// removed with the last, and never while a signal is being handled.
export function on(phase, fn) {
  steps[phase].add(fn);
  if (!listening) {
    listening = true;
    for (const sig of SIGNALS) process.on(sig, handler);
  }
  return () => {
    steps[phase].delete(fn);
    // Not at once: a signal already waiting for the event loop must find the listener, or it would take its default action.
    setImmediate(() => {
      if (!hit && listening && ORDER.every((p) => !steps[p].size)) {
        listening = false;
        for (const sig of SIGNALS) process.off(sig, handler);
      }
    });
  };
}
