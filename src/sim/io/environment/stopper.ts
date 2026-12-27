// The one place that reacts to SIGINT, SIGTERM and SIGHUP (closing the terminal) while a
// simulation is being built or run. Every layer registers its cleanup here, by phase. On the first
// signal the stopper owns the cleanup, keys first. The main path stops where it is (see settle) and
// never cleans up, rewrites a record or prints after a signal.
import { attempt, type Result } from '../../../kernel';

// A wait that is handed to settle(), so a signal ends it.
export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
const EXIT: Readonly<Record<string, number>> = { SIGINT: 130, SIGHUP: 129, SIGTERM: 143 };
const ORDER = ['keys', 'abort', 'faults', 'stamp', 'teardown', 'worktree'] as const;
const SETTLE_MS = 5000;
const SWEEP_MS = 1500;

export type StopPhase = (typeof ORDER)[number];
// A teardown step answers how many containers it could not remove.
export type StopStep = (signal: string) => unknown;

export type Stopper = {
  // Registers one cleanup step and returns the function that takes it back.
  readonly on: (phase: StopPhase, step: StopStep) => () => void;
  // Long calls, so the cleanup can wait for them before it removes containers by label.
  readonly track: <T>(promise: Promise<T>) => Promise<T>;
  readonly signal: () => AbortSignal;
  readonly isStopping: () => boolean;
  // True once a cleanup has ended and the process is still here, which only a test can bring about.
  readonly isSpent: () => boolean;
  // Returns the value, or never returns once a signal has arrived: the process exits under it.
  readonly settle: <T>(value: T | Promise<T>) => Promise<T>;
  // One turn of the event loop, so a signal that arrived while the main path ran without
  // yielding is handled before the main path goes on.
  readonly checkpoint: () => Promise<void>;
};

type State = {
  readonly steps: Readonly<Record<StopPhase, Set<StopStep>>>;
  readonly inflight: Set<Promise<unknown>>;
  readonly stop: AbortController;
  readonly spent: AbortController;
  readonly exit: (code: number) => void;
};

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const whenAborted = (signal: AbortSignal): Promise<void> =>
  new Promise((done) => signal.addEventListener('abort', () => done(), { once: true }));

// Every step runs, whatever the ones before it did.
const runEach = async (
  steps: ReadonlySet<StopStep>,
  signal: string,
): Promise<readonly Result<unknown>[]> => {
  const results: Result<unknown>[] = [];
  for (const step of [...steps]) {
    try {
      results.push({ ok: true, value: await step(signal) });
    } catch (error) {
      results.push({ ok: false, error });
    }
  }
  return results;
};

const leftBy = (results: readonly Result<unknown>[]): number =>
  results.reduce((sum, result) => sum + (result.ok ? Number(result.value) || 0 : 1), 0);

// Returns how many containers are still there after the second look.
const cleanUp = async (state: State, signal: string): Promise<number> => {
  const left: number[] = [];
  for (const phase of ORDER) {
    await runEach(state.steps[phase], signal);
    if (phase === 'abort') {
      await Promise.race([Promise.allSettled([...state.inflight]), wait(SETTLE_MS)]);
    }
    if (phase === 'teardown') {
      // The daemon can still finish a create request after the program that sent it is gone.
      await wait(SWEEP_MS);
      left.push(leftBy(await runEach(state.steps.teardown, signal)));
    }
  }
  return left.reduce((sum, count) => sum + count, 0);
};

const tellWhatIsLeft = (left: number): void => {
  const text = left
    ? `interrupted: ${left} container${left === 1 ? '' : 's'} of the simulation could not be ` +
      'removed. Run phaseproof sim down\n'
    : 'interrupted: what was started has been removed\n';
  // A message that cannot be written does not matter.
  attempt(() => process.stderr.write(text));
};

const createState = (exit: (code: number) => void): State => ({
  steps: {
    keys: new Set(),
    abort: new Set(),
    faults: new Set(),
    stamp: new Set(),
    teardown: new Set(),
    worktree: new Set(),
  },
  inflight: new Set(),
  stop: new AbortController(),
  spent: new AbortController(),
  exit,
});

type Listening = { readonly listen: () => void; readonly unlisten: () => void };

const listening = (handler: (signal: string) => void): Listening => ({
  listen: () => {
    for (const signal of SIGNALS) {
      if (!process.listeners(signal).includes(handler)) process.on(signal, handler);
    }
  },
  unlisten: () => {
    for (const signal of SIGNALS) process.off(signal, handler);
  },
});

const signalHandling = (state: State): Listening => {
  const handle = async (signal: string): Promise<void> => {
    if (state.stop.signal.aborted) return;
    state.stop.abort();
    const left = await cleanUp(state, signal);
    if (signal !== 'SIGHUP') tellWhatIsLeft(left);
    state.exit(EXIT[signal] ?? 143);
    // Only reached when exit does not end the process, as in a test: the main path goes on.
    state.spent.abort();
    listeners.unlisten();
  };
  const listeners = listening(handle);
  return listeners;
};

const registering =
  (state: State, listeners: Listening): Stopper['on'] =>
  (phase, step) => {
    state.steps[phase].add(step);
    listeners.listen();
    return () => {
      state.steps[phase].delete(step);
      // Not at once: a signal already waiting for the event loop must find the listener, or it
      // would take its default action.
      setImmediate(() => {
        const isIdle = ORDER.every((name) => state.steps[name].size === 0);
        if (!state.stop.signal.aborted && isIdle) listeners.unlisten();
      });
    };
  };

// One per command. `exit` ends the process.
export const createStopper = (exit: (code: number) => void): Stopper => {
  const state = createState(exit);
  const isStopping = (): boolean => state.stop.signal.aborted && !state.spent.signal.aborted;
  const settle = async <T>(value: T | Promise<T>): Promise<T> => {
    const settled = await value;
    if (isStopping()) await whenAborted(state.spent.signal);
    return settled;
  };
  return {
    on: registering(state, signalHandling(state)),
    track: (promise) => {
      state.inflight.add(promise);
      const done = (): boolean => state.inflight.delete(promise);
      promise.then(done, done);
      return promise;
    },
    signal: () => state.stop.signal,
    isStopping,
    isSpent: () => state.spent.signal.aborted,
    settle,
    checkpoint: () => settle(new Promise<void>((done) => setImmediate(done))),
  };
};
