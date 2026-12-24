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

type Line = { frames: number; socket: WebSocket | null };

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
    Object.assign(line, { frames: line.frames + 1 });
    if (line.frames > MAX_FRAMES) {
      ending.fail('too-many', `more than ${MAX_FRAMES} messages arrived and none matched`);
      return;
    }
    const found = matching(listening, data);
    if (found) ending.heard({ count: line.frames, value: found.value });
  };

const wire = (listening: Listening, line: Line, ending: Ending): void => {
  const opened = attempt(() => new WebSocket(listening.url));
  if (!opened.ok) {
    ending.fail('unreachable', 'the WebSocket address was refused');
    return;
  }
  const socket = opened.value;
  const closed = (): void =>
    ending.fail('closed', `the connection closed before a message matched (${line.frames} seen)`);
  Object.assign(line, { socket });
  Object.assign(socket, {
    onerror: () => ending.fail('unreachable', 'the WebSocket did not open'),
    onclose: closed,
    onopen: () => {
      // Node 24 and later report an error, not only a close, when the app drops an open
      // connection.
      Object.assign(socket, { onerror: closed });
      socket.send(listening.text);
    },
    onmessage: onFrame(listening, line, ending),
  });
};

const listen = (listening: Listening): Promise<Heard> =>
  new Promise((resolve, reject) => {
    const { step } = listening;
    const signal = listening.context.machine.stopper.signal();
    const line: Line = { frames: 0, socket: null };
    const over = new AbortController();
    const end = (settle: () => void): void => {
      if (over.signal.aborted) return;
      over.abort();
      clearTimeout(timer);
      signal.removeEventListener('abort', aborted);
      // It is already closed when this fails.
      attempt(() => line.socket?.close());
      settle();
    };
    const ending: Ending = {
      fail: (why, message) => end(() => reject(new StepFail(why, message))),
      heard: (heard) => end(() => resolve(heard)),
    };
    const timer = setTimeout(
      () => {
        const within = `within ${String(step['within'])} seconds (${line.frames} seen)`;
        ending.fail('no-message', `no message matched ${within}`);
      },
      Number(step['within']) * 1000,
    );
    const aborted = (): void => ending.fail('aborted', 'the run was interrupted');
    signal.addEventListener('abort', aborted, { once: true });
    wire(listening, line, ending);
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
