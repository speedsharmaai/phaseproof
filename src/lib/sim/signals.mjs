// The old calls, on the one stopper of the files here that are not converted yet.
import { stopper } from './bound.mjs';

export const interrupted = () => stopper().isStopping();
export const track = (promise) => stopper().track(promise);
export const abortSignal = () => stopper().signal();
export const checkpoint = () => stopper().checkpoint();
export const settle = (value) => stopper().settle(value);
export const on = (phase, fn) => stopper().on(phase, fn);
