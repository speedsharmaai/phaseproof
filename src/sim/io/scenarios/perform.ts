// The kinds of step, and the wait that repeats one of them until it holds.
import { BrowserFail } from '../../browser/spec';
import type { Captures } from '../../scenarios/fill';
import { StepFail } from '../../scenarios/step-fail';
import { called, fault, run, send } from './commands';
import type { Playing, Run, Step } from './context';
import { receive } from './receive';
import { realtime } from './realtime';
import { request } from './request';

// A timer can fire a moment before the clock reaches its time. An attempt that ends this close to
// the limit has reached it.
const TIMER_SLACK_MS = 50;

const browser: Run = async (context, step) => {
  try {
    return await context.browser(step, context.at);
  } catch (error) {
    if (error instanceof BrowserFail) throw new StepFail(error.why, error.message);
    throw error;
  }
};

const KINDS: ReadonlyMap<string, Run> = new Map(
  Object.entries({ request, run, send, receive, called, fault, realtime, browser }),
);

// A kind written as a list of one name runs as that name, as it did in 1.0.4.
export const perform: Run = (context, step, captures) => {
  const kind = KINDS.get(String(step['kind']));
  if (!kind) throw new TypeError(`${String(step['kind'])} is not a kind of step`);
  return kind(context, step, captures);
};

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

type Attempt = { readonly seen: unknown } | { readonly failed: StepFail };

const tried = async (
  context: Playing,
  step: Step,
  { captures, deadline }: { readonly captures: Captures; readonly deadline: number },
): Promise<Attempt> => {
  const poll = Object.assign({}, step['poll']);
  const timeout = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
  try {
    const seen = await perform(context, { ...poll, timeout }, captures);
    if (Date.now() <= deadline) return { seen };
    const late = `the condition held, but after the ${String(step['within'])} seconds`;
    throw new StepFail('timeout', `${late} the scenario allows`);
  } catch (error) {
    if (!(error instanceof StepFail)) throw error;
    return { failed: error };
  }
};

export const wait: Run = async (context, step, captures) => {
  const { stopper } = context.machine;
  const deadline = Date.now() + Number(step['within']) * 1000;
  for (;;) {
    const attempted = await tried(context, step, { captures, deadline });
    if ('seen' in attempted) return attempted.seen;
    await stopper.settle(undefined);
    if (Date.now() >= deadline - TIMER_SLACK_MS) {
      throw new StepFail(
        'timeout',
        `the condition did not hold within ${String(step['within'])} seconds ` +
          `(last: ${attempted.failed.message})`,
      );
    }
    await stopper.settle(sleep(Number(step['every'] ?? 1) * 1000));
  }
};
