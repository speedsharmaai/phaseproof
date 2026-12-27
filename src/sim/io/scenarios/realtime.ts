// The realtime step: a WebSocket through the door, one message sent, and a wait for one that
// matches. Frames that are not JSON or are too large are skipped.
import { attempt, parseJson } from '../../../kernel';
import { fill, subset, type Captures } from '../../scenarios/fill';
import { MAX_BODY, NODE_22, StepFail } from '../../scenarios/step-fail';
import type { Playing, Step } from './context';
import { doorTarget } from './request';

const MAX_FRAMES = 500;

type Heard = { readonly count: number; readonly value: unknown };

type Listening = {
  readonly context: Playing;
  readonly step: Step;
  readonly captures: Captures;
  readonly url: string;
  readonly text: string;
};

type Ending = {
  readonly fail: (why: string, message: string) => void;
  readonly heard: (heard: Heard) => void;
};

// The messages that have arrived, counted.
type Line = { readonly add: () => number; readonly count: () => number };

const countedLine = (): Line => {
  const frames: string[] = [];
  return { add: () => frames.push('message'), count: () => frames.length };
};

const matching = ({ step, captures }: Listening, data: string): { value: unknown } | null => {
  const read = attempt(() => {
    const value = parseJson(data);
    subset(value, step['match'], { captures, what: 'message field' });
    return { value };
  });
  return read.ok ? read.value : null;
};

const onFrame =
  (listening: Listening, line: Line, ending: Ending) =>
  (event: MessageEvent): void => {
    const data: unknown = event.data;
    if (typeof data !== 'string' || data.length > MAX_BODY) return;
    if (line.add() > MAX_FRAMES) {
      ending.fail('too-many', `more than ${MAX_FRAMES} messages arrived and none matched`);
      return;
    }
    const found = matching(listening, data);
    if (found) ending.heard({ count: line.count(), value: found.value });
  };

type Wiring = { readonly socket: WebSocket; readonly line: Line; readonly ending: Ending };

const wire = (listening: Listening, { socket, line, ending }: Wiring): void => {
  const unopened = (): void => ending.fail('unreachable', 'the WebSocket did not open');
  const closed = (): void =>
    ending.fail('closed', `the connection closed before a message matched (${line.count()} seen)`);
  socket.addEventListener('error', unopened);
  socket.addEventListener('close', closed);
  socket.addEventListener('open', () => {
    // Node 24 and later report an error, not only a close, when the app drops an open connection.
    socket.removeEventListener('error', unopened);
    socket.addEventListener('error', closed);
    socket.send(listening.text);
  });
  socket.addEventListener('message', onFrame(listening, line, ending));
};

const listen = (listening: Listening): Promise<Heard> =>
  new Promise((resolve, reject) => {
    const { step } = listening;
    const signal = listening.context.machine.stopper.signal();
    const line = countedLine();
    const opened = attempt(() => new WebSocket(listening.url));
    const over = new AbortController();
    const end = (settle: () => void): void => {
      if (over.signal.aborted) return;
      over.abort();
      clearTimeout(timer);
      signal.removeEventListener('abort', aborted);
      // It is already closed when this fails.
      if (opened.ok) attempt(() => opened.value.close());
      settle();
    };
    const ending: Ending = {
      fail: (why, message) => end(() => reject(new StepFail(why, message))),
      heard: (heard) => end(() => resolve(heard)),
    };
    const timer = setTimeout(
      () => {
        const within = `within ${String(step['within'])} seconds (${line.count()} seen)`;
        ending.fail('no-message', `no message matched ${within}`);
      },
      Number(step['within']) * 1000,
    );
    const aborted = (): void => ending.fail('aborted', 'the run was interrupted');
    signal.addEventListener('abort', aborted, { once: true });
    if (opened.ok) wire(listening, { socket: opened.value, line, ending });
    else ending.fail('unreachable', 'the WebSocket address was refused');
  });

export const realtime = async (
  context: Playing,
  step: Step,
  captures: Captures,
): Promise<unknown> => {
  if (typeof globalThis.WebSocket !== 'function') {
    throw new StepFail('node22', `${NODE_22}. This is Node ${process.versions.node}`);
  }
  const { port, path } = doorTarget(context, step, captures);
  const sent = fill(step['send'], captures);
  const text = typeof sent === 'string' ? sent : JSON.stringify(sent);
  return listen({ context, step, captures, url: `ws://127.0.0.1:${port}${path}`, text });
};
